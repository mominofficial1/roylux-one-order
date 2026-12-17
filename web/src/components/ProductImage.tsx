import React from 'react';
import type { CatalogItem } from '@roylux/shared';

interface ProductImageProps {
  item: CatalogItem;
  variant: 'hero' | 'tile' | 'thumb';
  eager?: boolean;
  className?: string;
}

export function decodeHoodieImage(slug: CatalogItem['slug']): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const img = new window.Image();
  img.src = `/images/hoodie-${slug}-1024.webp`;
  if (typeof img.decode === 'function') {
    return img.decode().catch(() => undefined);
  }
  return Promise.resolve();
}

export const ProductImage: React.FC<ProductImageProps> = ({
  item,
  variant,
  eager = false,
  className,
}) => {
  if (variant === 'thumb') {
    return (
      <picture>
        <source srcSet={`/images/thumb-${item.slug}.avif`} type="image/avif" />
        <source srcSet={`/images/thumb-${item.slug}.webp`} type="image/webp" />
        <img
          src={`/images/thumb-${item.slug}.jpg`}
          alt=""
          width={160}
          height={160}
          className={className}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
        />
      </picture>
    );
  }

  const sizes =
    variant === 'hero'
      ? '(max-width: 959px) 100vw, 58vw'
      : '(max-width: 767px) 50vw, 25vw';

  return (
    <picture className={variant === 'hero' ? 'hero-picture' : undefined}>
      <source
        type="image/avif"
        srcSet={`/images/hoodie-${item.slug}-640.avif 640w, /images/hoodie-${item.slug}-1024.avif 1024w`}
        sizes={sizes}
      />
      <source
        type="image/webp"
        srcSet={`/images/hoodie-${item.slug}-640.webp 640w, /images/hoodie-${item.slug}-1024.webp 1024w`}
        sizes={sizes}
      />
      <img
        src={`/images/hoodie-${item.slug}-1024.jpg`}
        srcSet={`/images/hoodie-${item.slug}-640.jpg 640w, /images/hoodie-${item.slug}-1024.jpg 1024w`}
        sizes={sizes}
        alt={item.alt}
        width={1024}
        height={1024}
        className={className}
        style={{ objectPosition: item.focalPoint }}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined}
        decoding={eager ? 'sync' : 'async'}
      />
    </picture>
  );
};
