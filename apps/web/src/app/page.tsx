'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/components/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useMessages } from '@/i18n/messages';
import { api } from '@/lib/session';

export default function HomePage() {
  const messages = useMessages();
  const { state, signOut, retry } = useAuth();
  const router = useRouter();
  const authenticated = state.status === 'authenticated';

  useEffect(() => {
    if (state.status === 'anonymous') router.replace('/login');
  }, [state.status, router]);

  const me = useQuery({
    queryKey: ['me'],
    enabled: authenticated,
    queryFn: async () => {
      const { data, error } = await api.GET('/me');
      if (error) throw new Error(error.message);
      return data;
    },
  });

  if (state.status === 'unavailable') {
    return (
      <main className="flex flex-col items-start gap-4 p-6">
        <p role="alert">{messages.home.unavailable}</p>
        <Button onClick={retry}>{messages.home.retry}</Button>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="p-6 text-muted-foreground">
        <p role="status">{messages.home.loading}</p>
      </main>
    );
  }
  const { user } = state;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{messages.home.greeting(user.displayName)}</h1>
          <Badge variant="secondary" data-testid="role">
            {messages.roles[user.role]}
          </Badge>
        </div>
        <Button variant="outline" onClick={() => void signOut()}>
          {messages.home.signOut}
        </Button>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{messages.home.yourHotels}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {me.isPending ? (
            <p className="text-muted-foreground">{messages.home.loading}</p>
          ) : me.isError ? (
            <p role="alert" className="text-destructive">
              {messages.home.loadError}
            </p>
          ) : me.data?.hotels.length ? (
            <ul data-testid="hotels">
              {me.data.hotels.map((hotel) => (
                <li key={hotel.id}>
                  {hotel.name} · {hotel.city}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{messages.home.noHotel}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{messages.home.comingSoon}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc pl-5" data-testid="features">
            {messages.roleFeatures[user.role].map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <footer className="text-muted-foreground text-sm">{messages.demoNotice}</footer>
    </main>
  );
}
