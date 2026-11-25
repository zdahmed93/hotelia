import { VOICE_REPORT_DRAFTS } from './data/voice-reports.js';
import { MARC_HOTEL } from './data/story.js';
import type { VoiceReport } from './scenarios.js';

/** The 20 voice reports, with the path of their recording when there is one. */
export function buildVoiceReports(): VoiceReport[] {
  return VOICE_REPORT_DRAFTS.map(({ recorded, ...report }) => ({
    ...report,
    hotel: MARC_HOTEL,
    audio: recorded ? `audio/${report.id}.m4a` : null,
  }));
}

/** What a recording reads: the transcript without its stage directions (« [bruit] »). */
export const spokenText = (transcript: string): string =>
  transcript
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
