import { ReactNode } from 'react';

import { AuthForm } from '@src/components/auth/AuthForm';
import { AdminPage, StatusMessage } from '@src/components/layout/AdminPage';
import { useAuth } from '@src/contexts/AuthContext';
import { getSupabaseConfigurationError } from '@src/services/supabase/client';

type ProtectedAdminRouteProps = {
  title: string;
  description: string;
  renderContent: (ownerId: string) => ReactNode;
};

export function ProtectedAdminRoute({
  title,
  description,
  renderContent,
}: ProtectedAdminRouteProps): ReactNode {
  const { session, loading, error, signOut } = useAuth();

  if (!session) {
    return (
      <AdminPage title={title} description={description}>
        {error && <StatusMessage error>{error}</StatusMessage>}
        {!error && loading && <StatusMessage>Restaurando sua sessão...</StatusMessage>}
        {getSupabaseConfigurationError() === null && (
          <>
            <AuthForm />
          </>
        )}
      </AdminPage>
    );
  }

  return (
    <AdminPage
      title={title}
      description={description}
      email={session.user.email}
      onSignOut={() => void signOut()}>
      {renderContent(session.user.id)}
    </AdminPage>
  );
}
