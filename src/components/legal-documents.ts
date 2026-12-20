// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
// The one list of beta legal documents: the footer links to these slugs and
// src/pages/beta/[document].astro builds one page for each.
export const legalDocuments = [
  { slug: 'privacy', title: 'Privacy Policy' },
  { slug: 'terms', title: 'Terms of Use' },
  { slug: 'licenses', title: 'Licenses' },
] as const;

export type LegalDocument = (typeof legalDocuments)[number]['slug'];

// The beta preview inside the current snapshot, e.g. /<sha>/beta/.
export const betaBase = import.meta.env.BASE_URL.replace(/\/$/, '') + '/beta/';
