import { photoFocus, photoSet, photoSize, photoSrc, type PhotoSlug } from "@/lib/photos";

/** The picture at the top of a page. Decorative: the heading under it says what the page is. */
export function PhotoBanner({ photo, className = "" }: { photo: PhotoSlug; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoSrc(photo)} srcSet={photoSet(photo)} sizes="(min-width: 1100px) 1050px, 100vw" alt="" {...photoSize(photo)} fetchPriority="high" decoding="async" style={{ objectPosition: photoFocus(photo) }} className={`block h-48 w-full rounded-[6px] object-cover sm:h-80 ${className}`} />
  );
}
