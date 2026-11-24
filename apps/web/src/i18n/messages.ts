import type { UserRole } from '@hotelia/shared';

/**
 * Every UI string lives here (French first; English is added as a second dictionary with the
 * same shape). Components read them through useMessages(), never as inline literals.
 */
export const fr = {
  appName: 'Hotelia',
  tagline: "L'assistant IA des équipes d'hôtel",
  demoNotice: 'Démonstrateur : toutes les données sont fictives.',
  login: {
    title: 'Connexion',
    description: 'Connectez-vous avec un compte de démonstration.',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    submit: 'Se connecter',
    submitting: 'Connexion…',
    emailRequired: 'Adresse e-mail requise',
    invalidEmail: 'Adresse e-mail invalide',
    passwordRequired: 'Mot de passe requis',
    invalidCredentials: 'E-mail ou mot de passe incorrect.',
    tooManyAttempts: 'Trop de tentatives. Réessayez dans une minute.',
    unreachable: "Le serveur ne répond pas. Vérifiez que l'API est démarrée.",
    demoAccounts: 'Comptes de démonstration',
  },
  home: {
    greeting: (name: string) => `Bonjour ${name}`,
    yourHotels: 'Vos hôtels',
    noHotel: 'Aucun hôtel rattaché',
    comingSoon: 'Bientôt disponible',
    signOut: 'Se déconnecter',
    loading: 'Chargement…',
    unavailable: 'Le serveur ne répond pas pour le moment. Votre session est conservée.',
    retry: 'Réessayer',
    loadError: 'Impossible de charger vos hôtels pour le moment.',
  },
  roles: {
    staff: 'Équipe',
    gm: 'Directeur',
    owner: 'Propriétaire',
    admin: 'Administrateur',
  } satisfies Record<UserRole, string>,
  /** What each role will find here, by roadmap phase (docs/ROADMAP.md). */
  roleFeatures: {
    staff: ['Assistant procédures (1.1)', 'Formation (1.2)', 'Pannes en photo (3.1)'],
    gm: ['File de validation (6.3)', 'Réponses aux avis (2.2)', 'Gestion du surbooking (2.3)'],
    owner: ['Tableau de bord (4.1)', 'Rapport hebdomadaire (4.3)'],
    admin: ['Modèles (6.4)', "Démo d'attaque (6.5)", 'Salle de contrôle (6.8)'],
  } satisfies Record<UserRole, string[]>,
} as const;

export type Messages = typeof fr;

export function useMessages(): Messages {
  return fr;
}
