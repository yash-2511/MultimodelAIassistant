'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function RootPage() {
  const router = useRouter();

  useEffect(() => {
    const newId = crypto.randomUUID();
    router.replace(`/${newId}`);
  }, [router]);

  return null;
}