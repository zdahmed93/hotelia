'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMessages } from '@/i18n/messages';
import type { SignInResult } from './auth-provider';

interface LoginFormProps {
  onSubmit: (email: string, password: string) => Promise<SignInResult>;
}

/** Pure form (tested in isolation): validation in French, API errors mapped to messages. */
export function LoginForm({ onSubmit }: LoginFormProps) {
  const t = useMessages().login;
  const schema = z.object({
    email: z.string().trim().min(1, t.emailRequired).pipe(z.email(t.invalidEmail)),
    password: z.string().min(1, t.passwordRequired),
  });
  type Values = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });
  const [failure, setFailure] = useState<Exclude<SignInResult, 'ok'>>();

  const submit = handleSubmit(async ({ email, password }) => {
    setFailure(undefined);
    const result = await onSubmit(email, password);
    if (result !== 'ok') setFailure(result);
  });

  const failureMessage = {
    invalid: t.invalidCredentials,
    'rate-limited': t.tooManyAttempts,
    unreachable: t.unreachable,
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t.email}</Label>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? 'email-error' : undefined}
          {...register('email')}
        />
        {errors.email && (
          <p id="email-error" role="alert" className="text-destructive text-sm">
            {errors.email.message}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{t.password}</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? 'password-error' : undefined}
          {...register('password')}
        />
        {errors.password && (
          <p id="password-error" role="alert" className="text-destructive text-sm">
            {errors.password.message}
          </p>
        )}
      </div>
      {failure && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{failureMessage[failure]}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? t.submitting : t.submit}
      </Button>
    </form>
  );
}
