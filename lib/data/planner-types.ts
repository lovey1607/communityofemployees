// ============================================================
// lib/data/planner-types.ts — Team Party Planner types shared by the server
// and the browser. Nothing here carries an exact per-head price: the browser
// only ever sees ranges until COE publishes the final offers for the top 2.
// ============================================================

export type NameVisibility = 'public' | 'verified_only' | 'masked';
export type DrinkTier = 'none' | 'mocktail' | 'beer' | 'imfl' | 'premium';
export type VotingMode = 'open' | 'company_email';
export type PollStatus = 'draft' | 'live' | 'closed' | 'handed_to_coe';

export const OCCASIONS = [
  { key: 'diwali', label: 'Diwali party', emoji: '🪔' },
  { key: 'year_end', label: 'Year-end / Christmas', emoji: '🎄' },
  { key: 'team_dinner', label: 'Team dinner', emoji: '🍽️' },
  { key: 'farewell', label: 'Farewell', emoji: '👋' },
  { key: 'celebration', label: 'Launch / win celebration', emoji: '🎉' },
  { key: 'offsite', label: 'Team outing', emoji: '🚌' },
] as const;
export type Occasion = (typeof OCCASIONS)[number]['key'];

export const HUBS = [
  { key: 'cyber_city', label: 'Cyber City / CyberHub', lat: 28.495, lng: 77.089 },
  { key: 'golf_course_road', label: 'Golf Course Road', lat: 28.455, lng: 77.097 },
  { key: 'udyog_vihar', label: 'Udyog Vihar', lat: 28.503, lng: 77.08 },
  { key: 'sohna_road', label: 'Sohna Road', lat: 28.41, lng: 77.043 },
  { key: 'mg_road', label: 'MG Road', lat: 28.479, lng: 77.081 },
  { key: 'sector_29', label: 'Sector 29', lat: 28.468, lng: 77.064 },
  { key: 'golf_course_ext', label: 'Golf Course Ext Rd', lat: 28.41, lng: 77.1 },
] as const;
export type HubKey = (typeof HUBS)[number]['key'];

export const TIME_WINDOWS = [
  { key: 'lunch', label: 'Lunch', hint: '12–4 pm' },
  { key: 'evening', label: 'Evening', hint: '6–10 pm' },
  { key: 'late', label: 'Late night', hint: '9 pm onwards' },
] as const;

export interface Brief {
  title: string;
  occasion: Occasion;
  headcount: number;
  budgetMin: number;
  budgetMax: number;
  date: string; // yyyy-mm-dd or ''
  timeWindow: 'lunch' | 'evening' | 'late';
  hub: HubKey;
  drinks: 'none' | 'beer_wine' | 'full_bar';
  food: 'mostly_veg' | 'mixed' | 'mostly_nonveg';
}

/** One package as the organiser and voters see it: a range, never a figure. */
export interface PublicOption {
  packageId: string;
  venueKey: string; // stable but not identifying
  label: string; // venue name only when allowed, else the masked label
  named: boolean;
  packageName: string;
  area: string;
  distanceKm: number | null;
  vibeTags: string[];
  cuisine: string[];
  priceRange: { min: number; max: number };
  allInclusiveNote: string;
  fitsBudget: boolean;
  drinkTier: DrinkTier;
  drinksSummary: string[];
  courses: { startersVeg: number; startersNonVeg: number; mainsVeg: number; mainsNonVeg: number; desserts: number };
  menu: { startersVeg: string[]; startersNonVeg: string[]; mainsVeg: string[]; mainsNonVeg: string[]; desserts: string[]; sides: string[] };
  minPax: number | null;
  durationHrs: number;
  inclusions: string[];
  rules: string[];
  validTill: string;
  slotNote: string | null;
  draft: boolean;
  score?: number;
  why?: string[];
}

export interface PollQuestions {
  venue: boolean;
  attending: boolean;
  food: boolean;
  drinks: boolean;
  dressCode: boolean;
  activities: boolean;
  cab: boolean;
}

export const DEFAULT_QUESTIONS: PollQuestions = {
  venue: true, attending: true, food: true, drinks: true, dressCode: false, activities: true, cab: false,
};

export const FOOD_PREFS = [
  { key: 'veg', label: 'Veg', emoji: '🥗' },
  { key: 'nonveg', label: 'Non-veg', emoji: '🍗' },
  { key: 'jain', label: 'Jain', emoji: '🌿' },
  { key: 'vegan', label: 'Vegan', emoji: '🌱' },
  { key: 'egg', label: 'Eggetarian', emoji: '🥚' },
] as const;
export const DRINK_PREFS = [
  { key: 'none', label: 'No alcohol', emoji: '🧃' },
  { key: 'mocktails', label: 'Mocktails', emoji: '🍹' },
  { key: 'beer', label: 'Beer / wine', emoji: '🍺' },
  { key: 'spirits', label: 'Spirits & cocktails', emoji: '🥃' },
] as const;
export const ACTIVITIES = [
  { key: 'dj', label: 'DJ & dancing', emoji: '🪩' },
  { key: 'comedian', label: 'Stand-up comic', emoji: '🎤' },
  { key: 'quiz', label: 'Quiz', emoji: '🧠' },
  { key: 'karaoke', label: 'Karaoke', emoji: '🎶' },
  { key: 'photobooth', label: 'Photo booth', emoji: '📸' },
  { key: 'games', label: 'Games', emoji: '🎯' },
] as const;
export const DRESS_CODES = [
  { key: 'none', label: 'No theme', emoji: '👕' },
  { key: 'ethnic', label: 'Ethnic', emoji: '🥻' },
  { key: 'black', label: 'All black', emoji: '🖤' },
  { key: 'retro', label: 'Bollywood retro', emoji: '🕺' },
] as const;

/** Aggregates only. Every breakdown is null when fewer than MIN_BREAKDOWN people answered. */
export const MIN_BREAKDOWN = 5;
export interface PollResults {
  responses: number;
  expected: number;
  suppressed: boolean;
  attending: { yes: number; maybe: number; no: number } | null;
  venues: { packageId: string; label: string; likes: number; favourites: number; score: number }[] | null;
  food: Record<string, number> | null;
  drinks: Record<string, number> | null;
  dressCode: Record<string, number> | null;
  activities: Record<string, number> | null;
  cab: { needs: number; byArea: Record<string, number> } | null;
}

export interface FinalOffer {
  packageId: string;
  label: string;
  packageName: string;
  finalPricePerHead: number;
  total: number;
  itemisation: { label: string; amount: number }[];
  validTill: string;
}

export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const rangeLabel = (r: { min: number; max: number }) => `${inr(r.min)}–${inr(r.max).replace('₹', '')}/head`;
