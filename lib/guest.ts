// Guest organisers: planner accounts created without signup.
export const GUEST_DOMAIN = 'guest.communityofemployees.com';
export const isGuestDomain = (d: string | null | undefined) => d === GUEST_DOMAIN;
