'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/components/auth-provider';
import { LoginForm } from '@/components/login-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useMessages } from '@/i18n/messages';

const DEMO_ACCOUNTS = [
  { email: 'lea@hotelia.example', role: 'staff' },
  { email: 'nadia@hotelia.example', role: 'staff' },
  { email: 'marc@hotelia.example', role: 'gm' },
  { email: 'sophie@hotelia.example', role: 'owner' },
  { email: 'admin@hotelia.example', role: 'admin' },
] as const;

export default function LoginPage() {
  const messages = useMessages();
  const { state, signIn } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state.status === 'authenticated') router.replace('/');
  }, [state.status, router]);

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="text-center">
          <h1 className="text-3xl font-semibold">{messages.appName}</h1>
          <p className="text-muted-foreground">{messages.tagline}</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{messages.login.title}</h2>
            </CardTitle>
            <CardDescription>{messages.login.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm onSubmit={signIn} />
          </CardContent>
        </Card>
        <footer className="text-muted-foreground text-sm">
          <h2 className="font-medium">{messages.login.demoAccounts}</h2>
          <ul className="mt-1">
            {DEMO_ACCOUNTS.map((account) => (
              <li key={account.email}>
                {account.email} · {messages.roles[account.role]}
              </li>
            ))}
          </ul>
          <p className="mt-2">{messages.demoNotice}</p>
        </footer>
      </div>
    </main>
  );
}
