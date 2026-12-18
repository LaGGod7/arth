"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { ApplicationStatus, DocumentStatus, DocumentType } from "@/generated/prisma/enums";
import { AiServiceError, getAiService, ocrCertificateResponseSchema } from "@/lib/ai-service";
import { getCurrentUser, requireApplicant } from "@/lib/auth/guards";
import { hasAdminAccess } from "@/lib/auth/roles";
import {
  createDocumentDownloadUrl,
  deleteDocumentAsset,
  uploadAuthenticatedDocument,
} from "@/lib/cloudinary";
import {
  ACCEPTED_DOCUMENT_TYPES,
  detectDocumentType,
  MAX_DOCUMENT_BYTES,
  safeOriginalFilename,
} from "@/lib/document-files";
import { prisma } from "@/lib/prisma";

export interface DocumentActionState {
  message?: string;
  success?: boolean;
}

const uploadSchema = z.object({ type: z.enum(DocumentType) });
const applicantUploadStatuses = [ApplicationStatus.DRAFT, ApplicationStatus.SUBMITTED];

export async function uploadDocumentAction(
  applicationId: string,
  _previousState: DocumentActionState,
  formData: FormData,
): Promise<DocumentActionState> {
  const user = await requireApplicant();
  const application = await prisma.application.findFirst({
    where: { id: applicationId, userId: user.id, status: { in: applicantUploadStatuses } },
    select: { id: true },
  });
  if (!application) notFound();

  const parsed = uploadSchema.safeParse({ type: formData.get("type") });
  const file = formData.get("file");
  if (!parsed.success || !(file instanceof File)) {
    return { message: "Choose a document type and file." };
  }
  if (file.size === 0 || file.size > MAX_DOCUMENT_BYTES) {
    return { message: "The file must be between 1 byte and 5 MB." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detectedType = detectDocumentType(bytes);
  if (!detectedType || !ACCEPTED_DOCUMENT_TYPES.includes(detectedType)) {
    return { message: "Upload a genuine PDF, JPEG, PNG, or WebP file." };
  }
  if (file.type && file.type !== detectedType) {
    return { message: "The file contents do not match its declared format." };
  }

  const originalFileName = safeOriginalFilename(file.name);
  const checksum = createHash("sha256").update(bytes).digest("hex");
  let asset: Awaited<ReturnType<typeof uploadAuthenticatedDocument>> | undefined;

  try {
    asset = await uploadAuthenticatedDocument(Buffer.from(bytes), application.id);
    await prisma.documentUpload.create({
      data: {
        applicationId: application.id,
        uploadedById: user.id,
        type: parsed.data.type,
        originalFileName,
        storageKey: asset.publicId,
        storageVersion: asset.version,
        storageFormat: asset.format,
        storageResourceType: asset.resourceType,
        storageDeliveryType: asset.deliveryType,
        mimeType: detectedType,
        sizeBytes: asset.bytes,
        checksum,
      },
    });
  } catch (error) {
    // The person sees a generic message; the real cause goes to the server log (never the file or any secret).
    console.error(
      "[documents] upload failed:",
      error instanceof Error ? `${error.name}: ${error.message}` : typeof error === "object" ? JSON.stringify(error) : String(error),
    );
    if (asset) {
      await deleteDocumentAsset({
        publicId: asset.publicId,
        resourceType: asset.resourceType,
        deliveryType: asset.deliveryType,
      }).catch(() => undefined);
    }
    return { message: "The document could not be stored. Please try again." };
  }

  revalidatePath(`/applications/new`);
  return { message: "Document uploaded securely.", success: true };
}

export async function removeDocumentAction(applicationId: string, documentId: string): Promise<DocumentActionState> {
  const user = await requireApplicant();
  if (typeof applicationId !== "string" || !applicationId || typeof documentId !== "string" || !documentId) {
    return { message: "Select a document to remove." };
  }
  try {
    await prisma.$transaction(async transaction => {
      // Claim the exact row before contacting storage. A failed destroy rolls
      // back the delete so we keep the storage key needed for a retry.
      const document = await transaction.documentUpload.delete({
        where: {
          id: documentId,
          applicationId,
          application: { userId: user.id, status: { in: applicantUploadStatuses } },
          storageProvider: "cloudinary",
          status: { not: DocumentStatus.PROCESSING },
        },
        select: { storageKey: true, storageResourceType: true, storageDeliveryType: true },
      });
      await deleteDocumentAsset({
        publicId: document.storageKey,
        resourceType: document.storageResourceType,
        deliveryType: document.storageDeliveryType,
      });
    }, { timeout: 15_000 });
  } catch {
    return { message: "Removal could not be confirmed. Refresh the page and retry if the file is still listed." };
  }

  revalidatePath("/applications/new");
  revalidatePath("/admin");
  revalidatePath(`/admin/applications/${applicationId}`);
  revalidatePath("/asha-worker/[caseId]", "page");
  return { success: true };
}

export async function processDocumentOcrAction(applicationId: string, documentId: string) {
  const user = await requireApplicant();
  const document = await prisma.documentUpload.findFirst({
    where: {
      id: documentId,
      applicationId,
      application: { userId: user.id, status: { in: applicantUploadStatuses } },
      type: { in: [DocumentType.CASTE_CERTIFICATE, DocumentType.INCOME_PROOF] },
      ocrConfirmedAt: null,
      status: { notIn: [DocumentStatus.PROCESSING, DocumentStatus.VERIFIED, DocumentStatus.REJECTED] },
    },
  });
  if (!document || !document.storageFormat) notFound();

  const claimed = await prisma.documentUpload.updateMany({
    where: { id: document.id, status: document.status, ocrConfirmedAt: null },
    data: { status: DocumentStatus.PROCESSING, failureReason: null },
  });
  if (!claimed.count) return;

  let failureReason = "Could not retrieve the uploaded file. Check Download and try again.";
  try {
    const downloadUrl = createDocumentDownloadUrl({
      publicId: document.storageKey,
      format: document.storageFormat,
      resourceType: document.storageResourceType,
      deliveryType: document.storageDeliveryType,
      filename: document.originalFileName,
    });
    const response = await fetch(downloadUrl, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error("Stored document could not be read");
    const file = new Blob([await response.arrayBuffer()], { type: document.mimeType });
    failureReason = "Certificate reading is unavailable. Please retry later.";
    const result = await getAiService().ocrCertificate({
      file,
      filename: document.originalFileName,
      docType: document.type === DocumentType.CASTE_CERTIFICATE ? "caste" : "income",
    });

    failureReason = "Could not save extracted details. Please retry.";
    await prisma.documentUpload.updateMany({
      where: { id: document.id, status: DocumentStatus.PROCESSING },
      data: {
        status: DocumentStatus.PROCESSED,
        extractedData: structuredClone(result),
        failureReason: null,
      },
    });
  } catch (error) {
    if (error instanceof AiServiceError && ["INVALID_REQUEST", "INVALID_RESPONSE"].includes(error.code)) {
      failureReason = "Check the certificate type and upload a clear, complete image or PDF.";
    }
    await prisma.documentUpload.updateMany({
      where: { id: document.id, status: DocumentStatus.PROCESSING },
      data: {
        status: DocumentStatus.FAILED,
        failureReason,
      },
    });
  }

  revalidatePath(`/applications/new`);
}

export async function confirmDocumentExtractionAction(applicationId: string, documentId: string) {
  const user = await requireApplicant();
  const document = await prisma.documentUpload.findFirst({
    where: {
      id: documentId,
      applicationId,
      application: { userId: user.id, status: { in: applicantUploadStatuses } },
      status: DocumentStatus.PROCESSED,
      ocrConfirmedAt: null,
    },
    select: { id: true, type: true, extractedData: true },
  });
  if (!document) notFound();
  const extracted = ocrCertificateResponseSchema.safeParse(document.extractedData);
  if (!extracted.success) throw new Error("The extracted data is no longer valid");

  await prisma.$transaction(async (transaction) => {
    const confirmed = await transaction.documentUpload.updateMany({
      where: { id: document.id, status: DocumentStatus.PROCESSED, ocrConfirmedAt: null },
      data: { ocrConfirmedAt: new Date() },
    });
    if (!confirmed.count) return;
    if (
      document.type === DocumentType.INCOME_PROOF &&
      extracted.data.extracted_fields.annual_income != null
    ) {
      await transaction.application.updateMany({
        where: { id: applicationId, userId: user.id },
        data: { annualIncome: extracted.data.extracted_fields.annual_income },
      });
    }
  });

  revalidatePath(`/applications/new`);
}

export async function downloadDocumentAction(documentId: string) {
  const user = await getCurrentUser();
  if (!user?.isActive) redirect("/login");
  const document = await prisma.documentUpload.findUnique({
    where: { id: documentId },
    include: { application: { select: { userId: true } } },
  });
  if (!document || !document.storageFormat) notFound();
  if (document.application.userId !== user.id && !hasAdminAccess(user.role)) notFound();

  redirect(createDocumentDownloadUrl({
    publicId: document.storageKey,
    format: document.storageFormat,
    resourceType: document.storageResourceType,
    deliveryType: document.storageDeliveryType,
    filename: document.originalFileName,
  }));
}
