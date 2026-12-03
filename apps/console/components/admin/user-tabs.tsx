import { AdminTabs } from './tabs';

/** Users: people with an account, and visitors who are not signed in (ADR 0111). */
export function UserTabs() {
  return (
    <AdminTabs
      label="Users"
      items={[
        { href: '/users', label: 'Signed in' },
        { href: '/users/visitors', label: 'Not signed in' },
      ]}
    />
  );
}
