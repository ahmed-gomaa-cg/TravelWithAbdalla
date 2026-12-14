# Content module

The owner-only Content area is available under `/admin/content` and provides bounded editors for blog posts, FAQs, the seven fixed site pages, navigation, the announcement bar, and reusable media. Text is plain text; every bilingual field has Arabic and English tabs and reports a missing English translation.

Pages expose only section kinds supported by the public renderer. Policy pages remain drafts until the owner reviews the legal copy. Links accept internal paths or credential-free `https:` URLs. Media deletion checks settings, page media, sections, and blog references before removing a row.

All mutations use `adminAction`; configured deployments use the authenticated cookie-session client and owner RLS. DEMO mode intentionally returns the shared read-only message. Blog covers and media uploads use the shared browser preparation contract (25 MiB original, 2400 px longest edge, 900 KiB prepared target) before the shared server validation and storage action; media metadata is saved separately by the owner.
