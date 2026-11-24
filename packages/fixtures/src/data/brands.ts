import type { Brand } from '@hotelia/shared';

/** The 3 fictional brands of the group. Any resemblance to a real brand is unintended. */
export const BRANDS: readonly Brand[] = [
  {
    code: 'ESC',
    name: 'Escale',
    segment: 'economy',
    tone: 'Simple, chaleureux et direct : phrases courtes, vouvoiement, pas de formules pompeuses.',
  },
  {
    code: 'AUR',
    name: 'Aurore',
    segment: 'midscale',
    tone: 'Professionnel et attentionné : précis, courtois, orienté solution.',
  },
  {
    code: 'OMB',
    name: 'Maison Ombrelle',
    segment: 'luxury',
    tone: 'Très soigné : formules de politesse complètes, attention personnalisée, aucun jargon.',
  },
];
