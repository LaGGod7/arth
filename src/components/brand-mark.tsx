import Link from "next/link";
import Image from "next/image";

export function BrandMark({ href = "/", inverse = false }: { href?: string; inverse?: boolean }) {
  return (
    <Link className={`inline-flex items-center gap-3.5 font-bold tracking-tight ${inverse ? "text-white" : "text-black"}`} href={href}>
      <Image
        src="/images/arth-logo.png"
        alt="Arth logo"
        width={48}
        height={48}
        className="size-12 shrink-0 rounded-full object-contain drop-shadow-[0_2px_6px_rgba(30,58,43,0.35)]"
      />
      <span className="text-xl font-serif">Arth</span>
    </Link>
  );
}

