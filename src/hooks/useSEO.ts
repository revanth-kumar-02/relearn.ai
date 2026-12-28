import { useEffect } from 'react';
import { DEFAULT_SEO_CONFIG } from '../config/seo';

export interface UseSEOProps {
  title?: string;
  description?: string;
  canonical?: string;
  noindex?: boolean;
  nofollow?: boolean;
  ogType?: 'website' | 'article' | 'profile';
  ogImage?: string;
  ogImageAlt?: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  ogLocale?: string;
  jsonLd?: Record<string, any> | Record<string, any>[];
  exactTitle?: boolean;
}

interface TagSnapshot {
  el: HTMLMetaElement | HTMLLinkElement;
  attr: 'content' | 'href';
  previous: string | null;
  created: boolean;
}

function updateMetaTag(
  attributeName: string,
  attributeValue: string,
  content: string,
  snapshots: TagSnapshot[]
): void {
  let element = document.querySelector(
    `meta[${attributeName}="${attributeValue}"]`
  ) as HTMLMetaElement | null;
  const created = !element;
  const previous = element ? element.getAttribute('content') : null;
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attributeName, attributeValue);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
  snapshots.push({ el: element, attr: 'content', previous, created });
}

function updateLinkTag(rel: string, href: string, snapshots: TagSnapshot[]): void {
  let element = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  const created = !element;
  const previous = element ? element.getAttribute('href') : null;
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', rel);
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
  snapshots.push({ el: element, attr: 'href', previous, created });
}

export function useSEO({
  title,
  description,
  canonical,
  noindex = false,
  nofollow = false,
  ogType = 'website',
  ogImage,
  ogImageAlt,
  ogImageWidth,
  ogImageHeight,
  ogLocale,
  jsonLd,
  exactTitle = false,
}: UseSEOProps = {}) {
  useEffect(() => {
    const snapshots: TagSnapshot[] = [];
    const previousTitle = document.title;

    const formattedTitle = title
      ? exactTitle
        ? title
        : DEFAULT_SEO_CONFIG.titleTemplate.replace('%s', title)
      : DEFAULT_SEO_CONFIG.defaultTitle;
    document.title = formattedTitle;

    const metaDescription = description || DEFAULT_SEO_CONFIG.defaultDescription;
    updateMetaTag('name', 'description', metaDescription, snapshots);

    const robotsDirective = noindex
      ? nofollow
        ? 'noindex, nofollow'
        : 'noindex, follow'
      : 'index, follow';
    updateMetaTag('name', 'robots', robotsDirective, snapshots);

    const canonicalUrl = canonical || `${DEFAULT_SEO_CONFIG.siteUrl}/`;
    updateLinkTag('canonical', canonicalUrl, snapshots);

    const imageToUse = ogImage || DEFAULT_SEO_CONFIG.defaultImage;
    const imageAltToUse = ogImageAlt || DEFAULT_SEO_CONFIG.defaultImageAlt;
    const widthToUse = String(ogImageWidth ?? DEFAULT_SEO_CONFIG.defaultImageWidth);
    const heightToUse = String(ogImageHeight ?? DEFAULT_SEO_CONFIG.defaultImageHeight);
    const localeToUse = ogLocale || DEFAULT_SEO_CONFIG.ogLocale;

    updateMetaTag('property', 'og:title', formattedTitle, snapshots);
    updateMetaTag('property', 'og:description', metaDescription, snapshots);
    updateMetaTag('property', 'og:type', ogType, snapshots);
    updateMetaTag('property', 'og:locale', localeToUse, snapshots);
    updateMetaTag('property', 'og:url', canonicalUrl, snapshots);
    updateMetaTag('property', 'og:site_name', DEFAULT_SEO_CONFIG.brandName, snapshots);
    updateMetaTag('property', 'og:image', imageToUse, snapshots);
    updateMetaTag('property', 'og:image:width', widthToUse, snapshots);
    updateMetaTag('property', 'og:image:height', heightToUse, snapshots);
    updateMetaTag('property', 'og:image:alt', imageAltToUse, snapshots);

    updateMetaTag('name', 'twitter:card', 'summary_large_image', snapshots);
    updateMetaTag('name', 'twitter:title', formattedTitle, snapshots);
    updateMetaTag('name', 'twitter:description', metaDescription, snapshots);
    updateMetaTag('name', 'twitter:image', imageToUse, snapshots);
    updateMetaTag('name', 'twitter:image:alt', imageAltToUse, snapshots);

    let jsonLdScript: HTMLScriptElement | null = null;
    if (jsonLd) {
      jsonLdScript = document.createElement('script');
      jsonLdScript.setAttribute('type', 'application/ld+json');
      jsonLdScript.setAttribute('data-dynamic-seo', 'true');
      jsonLdScript.textContent = JSON.stringify(jsonLd);
      document.head.appendChild(jsonLdScript);
    }

    // Restore previous metadata cleanly on unmount / navigation so stale tags never linger.
    return () => {
      document.title = previousTitle;
      for (const snap of snapshots) {
        if (snap.created) {
          snap.el.parentNode?.removeChild(snap.el);
        } else if (snap.previous !== null) {
          snap.el.setAttribute(snap.attr, snap.previous);
        }
      }
      if (jsonLdScript && jsonLdScript.parentNode) {
        jsonLdScript.parentNode.removeChild(jsonLdScript);
      }
    };
  }, [
    title,
    description,
    canonical,
    noindex,
    nofollow,
    ogType,
    ogImage,
    ogImageAlt,
    ogImageWidth,
    ogImageHeight,
    ogLocale,
    jsonLd,
    exactTitle,
  ]);
}
