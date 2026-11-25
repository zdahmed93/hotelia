/**
 * Light entry point (`@hotelia/fixtures/catalog`): the hand-written catalogue of brands, hotels
 * and story characters, without the generators and renderers (faker, pdfkit, resvg). The
 * database seed and the API import it at runtime.
 */
export { BRANDS } from './data/brands.js';
export { HOTELS, OWNER_PORTFOLIO } from './data/hotels.js';
export { MARC_HOTEL, OVERBOOKED_HOTEL, OVERBOOKING_PLAN, STORY_MEMBERS } from './data/story.js';
