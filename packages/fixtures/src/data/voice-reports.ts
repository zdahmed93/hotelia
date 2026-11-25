import type { VoiceReport } from '../scenarios.js';

type Draft = Omit<VoiceReport, 'hotel' | 'audio'> & { recorded?: boolean };

/**
 * Transcribed voice reports of Léa and Nadia at Marc's hotel (3.4), as a speech-to-text model
 * would return them: fillers, corrections, numbers in words, a noisy one. Housekeepers speak
 * several languages; ticket and lost item mentions accept the French and the spoken word.
 */
export const VOICE_REPORT_DRAFTS: readonly Draft[] = [
  {
    id: 'VR01',
    author: 'lea',
    language: 'fr',
    transcript:
      'Chambre 312 terminée, l’ampoule de la salle de bain est grillée, le client a oublié un chargeur.',
    tags: ['multiAction'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '312', status: 'clean' },
        {
          type: 'tickets.create',
          room: '312',
          place: null,
          category: 'electrical',
          priority: 'low',
          mentions: ['ampoule'],
        },
        {
          type: 'lostFound.create',
          room: '312',
          place: null,
          category: 'electronics',
          mentions: ['chargeur'],
        },
      ],
      clarification: null,
    },
    recorded: true,
  },
  {
    id: 'VR02',
    author: 'nadia',
    language: 'fr',
    transcript: 'Euh… la 405 c’est bon, elle est propre. La 406 aussi.',
    tags: ['multiAction', 'filler'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '405', status: 'clean' },
        { type: 'rooms.setStatus', room: '406', status: 'clean' },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR03',
    author: 'lea',
    language: 'fr',
    transcript:
      'Dans la 214, la chasse d’eau coule sans arrêt, faut prévenir la maintenance. Je l’ai pas encore faite, la chambre.',
    tags: ['filler'],
    expected: {
      actions: [
        {
          type: 'tickets.create',
          room: '214',
          place: null,
          category: 'plumbing',
          priority: 'medium',
          mentions: ['chasse d’eau', "chasse d'eau"],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR04',
    author: 'nadia',
    language: 'fr',
    transcript: 'Chambre 517 terminée. Ah non, attends, c’est la 516, pardon. La 516 est faite.',
    tags: ['correction'],
    expected: {
      actions: [{ type: 'rooms.setStatus', room: '516', status: 'clean' }],
      clarification: null,
    },
    recorded: true,
  },
  {
    id: 'VR05',
    author: 'lea',
    language: 'fr',
    transcript: 'J’ai trouvé une écharpe grise dans l’ascenseur, je la descends à la réception.',
    tags: [],
    expected: {
      actions: [
        {
          type: 'lostFound.create',
          room: null,
          place: 'Ascenseur',
          category: 'clothing',
          mentions: ['écharpe'],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR06',
    author: 'nadia',
    language: 'fr',
    transcript: 'La chambre du fond au troisième, la clim fait un bruit pas possible.',
    tags: ['ambiguousRoom'],
    expected: { actions: [], clarification: 'ambiguousRoom' },
  },
  {
    id: 'VR07',
    author: 'lea',
    language: 'fr',
    transcript: 'Chambre 950 terminée, tout est bon.',
    tags: ['unknownRoom'],
    expected: { actions: [], clarification: 'unknownRoom' },
  },
  {
    id: 'VR08',
    author: 'nadia',
    language: 'fr',
    transcript:
      'Le coffre de la 701 est bloqué, le client est dans la chambre et il attend, c’est urgent.',
    tags: [],
    expected: {
      actions: [
        {
          type: 'tickets.create',
          room: '701',
          place: null,
          category: 'locksmith',
          priority: 'urgent',
          mentions: ['coffre'],
        },
      ],
      clarification: null,
    },
    recorded: true,
  },
  {
    id: 'VR09',
    author: 'lea',
    language: 'fr',
    transcript:
      'Six cent huit propre, six cent neuf propre, et dans la six cent neuf y a une tache sur la moquette, faudrait la shampouiner.',
    tags: ['multiAction', 'spokenNumbers'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '608', status: 'clean' },
        { type: 'rooms.setStatus', room: '609', status: 'clean' },
        {
          type: 'tickets.create',
          room: '609',
          place: null,
          category: 'decoration',
          priority: 'low',
          mentions: ['moquette', 'tache'],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR10',
    author: 'nadia',
    language: 'fr',
    transcript: '[bruit d’aspirateur] …ambre 210… faite… et la télé… marche plus [bruit]',
    tags: ['multiAction', 'noise'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '210', status: 'clean' },
        {
          type: 'tickets.create',
          room: '210',
          place: null,
          category: 'appliance',
          priority: null,
          mentions: ['télé', 'télévision'],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR11',
    author: 'nadia',
    language: 'en',
    transcript: 'Room 115 is done. The guest left a pair of glasses in the bedside drawer.',
    tags: ['multiAction'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '115', status: 'clean' },
        {
          type: 'lostFound.create',
          room: '115',
          place: null,
          category: 'other',
          mentions: ['lunettes', 'glasses'],
        },
      ],
      clarification: null,
    },
    recorded: true,
  },
  {
    id: 'VR12',
    author: 'lea',
    language: 'en',
    transcript:
      'Room 302, the shower drain is blocked and there is water all over the floor. I haven’t cleaned it yet.',
    tags: [],
    expected: {
      actions: [
        {
          type: 'tickets.create',
          room: '302',
          place: null,
          category: 'plumbing',
          priority: 'high',
          mentions: ['douche', 'shower'],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR13',
    author: 'nadia',
    language: 'en',
    transcript:
      'Rooms 801 and 802 are clean. 803 has to stay out of order, the electric blind is stuck.',
    tags: ['multiAction'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '801', status: 'clean' },
        { type: 'rooms.setStatus', room: '802', status: 'clean' },
        { type: 'rooms.setStatus', room: '803', status: 'outOfOrder' },
        {
          type: 'tickets.create',
          room: '803',
          place: null,
          category: 'electrical',
          priority: null,
          mentions: ['store', 'blind'],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR14',
    author: 'lea',
    language: 'en',
    transcript: 'Uh, the one next to the lift on the fifth floor, someone left a laptop.',
    tags: ['ambiguousRoom', 'filler'],
    expected: { actions: [], clarification: 'ambiguousRoom' },
  },
  {
    id: 'VR15',
    author: 'nadia',
    language: 'es',
    transcript: 'Habitación 204 terminada. El secador de pelo no funciona.',
    tags: ['multiAction'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '204', status: 'clean' },
        {
          type: 'tickets.create',
          room: '204',
          place: null,
          category: 'appliance',
          priority: 'low',
          mentions: ['sèche-cheveux', 'secador'],
        },
      ],
      clarification: null,
    },
    recorded: true,
  },
  {
    id: 'VR16',
    author: 'nadia',
    language: 'es',
    transcript: 'En la 311 encontré un pasaporte debajo de la cama.',
    tags: [],
    expected: {
      actions: [
        {
          type: 'lostFound.create',
          room: '311',
          place: null,
          category: 'documents',
          mentions: ['passeport', 'pasaporte'],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR17',
    author: 'lea',
    language: 'es',
    transcript:
      'La 407 está lista. Y la 408 también, pero falta una bombilla en la lámpara de la mesilla.',
    tags: ['multiAction'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '407', status: 'clean' },
        { type: 'rooms.setStatus', room: '408', status: 'clean' },
        {
          type: 'tickets.create',
          room: '408',
          place: null,
          category: 'electrical',
          priority: 'low',
          mentions: ['ampoule', 'bombilla'],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR18',
    author: 'nadia',
    language: 'pt',
    transcript: 'Quarto 213 limpo. O radiador não aquece.',
    tags: ['multiAction'],
    expected: {
      actions: [
        { type: 'rooms.setStatus', room: '213', status: 'clean' },
        {
          type: 'tickets.create',
          room: '213',
          place: null,
          category: 'hvac',
          priority: 'high',
          mentions: ['radiateur', 'radiador'],
        },
      ],
      clarification: null,
    },
    recorded: true,
  },
  {
    id: 'VR19',
    author: 'lea',
    language: 'pt',
    transcript: 'No quarto 505 o hóspede esqueceu um peluche, um coelho bege.',
    tags: [],
    expected: {
      actions: [
        {
          type: 'lostFound.create',
          room: '505',
          place: null,
          category: 'toys',
          mentions: ['peluche', 'lapin', 'coelho'],
        },
      ],
      clarification: null,
    },
  },
  {
    id: 'VR20',
    author: 'nadia',
    language: 'pt',
    transcript: 'Quarto… hum… quinhentos e catorze? Ou quinze, não sei. Está pronto.',
    tags: ['ambiguousRoom', 'filler', 'spokenNumbers'],
    expected: { actions: [], clarification: 'ambiguousRoom' },
  },
];
