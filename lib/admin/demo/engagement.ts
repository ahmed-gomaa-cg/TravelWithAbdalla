export type EngagementReview = {
  id: string;
  trip_id: string;
  name: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment_source_locale: "ar" | "en";
  comment_ar: string | null;
  comment_en: string | null;
  photos: string[];
  source: "facebook" | "whatsapp" | "manual";
  is_approved: boolean;
  created_at: string;
  is_demo: true;
};

export type EngagementInquiry = {
  id: string;
  kind: "group" | "private_yacht" | "contact";
  name: string;
  phone: string | null;
  email: string | null;
  organization: string | null;
  people_count: number | null;
  preferred_date: string | null;
  trip_id: string | null;
  message: string | null;
  status: "new" | "contacted" | "closed";
  locale: "ar" | "en";
  admin_notes: string | null;
  created_at: string;
  is_demo: true;
};

const trip = (index: number) => `a4000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

export const engagementReviews: EngagementReview[] = [
  { id: "e1000000-0000-4000-8000-000000000001", trip_id: trip(1), name: "Demo Salma", rating: 5, comment_source_locale: "en", comment_ar: null, comment_en: "Demo review: the organisation was clear and the team was helpful.", photos: [], source: "whatsapp", is_approved: true, created_at: "2026-10-18T09:00:00Z", is_demo: true },
  { id: "e1000000-0000-4000-8000-000000000002", trip_id: trip(2), name: "Demo Nora", rating: 4, comment_source_locale: "en", comment_ar: null, comment_en: "Demo review: the itinerary was well organised.", photos: [], source: "facebook", is_approved: false, created_at: "2026-10-21T12:00:00Z", is_demo: true },
];

export const engagementInquiries: EngagementInquiry[] = [
  { id: "e2000000-0000-4000-8000-000000000001", kind: "group", name: "Demo Maha", phone: "01012345678", email: "maha.demo@example.invalid", organization: "Demo Team", people_count: 18, preferred_date: "2026-11-12", trip_id: trip(1), message: "Demo group request.", status: "new", locale: "en", admin_notes: null, created_at: "2026-10-23T08:00:00Z", is_demo: true },
  { id: "e2000000-0000-4000-8000-000000000002", kind: "private_yacht", name: "Demo Karim", phone: "01112345678", email: null, organization: null, people_count: 8, preferred_date: "2026-11-15", trip_id: trip(2), message: "Demo private yacht request.", status: "contacted", locale: "en", admin_notes: "Demo follow-up", created_at: "2026-10-20T08:00:00Z", is_demo: true },
  { id: "e2000000-0000-4000-8000-000000000003", kind: "contact", name: "Demo Hend", phone: null, email: "hend.demo@example.invalid", organization: null, people_count: null, preferred_date: null, trip_id: null, message: "Demo contact message.", status: "closed", locale: "en", admin_notes: "Demo closed", created_at: "2026-10-19T08:00:00Z", is_demo: true },
];
