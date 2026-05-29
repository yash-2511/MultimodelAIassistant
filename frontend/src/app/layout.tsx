import './globals.css';
import { ToastProvider } from '@/context/ToastContext';

export const metadata = {
  title: 'Multi-Modal AI Assistant',
  description: 'Next.js frontend for the multi-modal AI assistant'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
