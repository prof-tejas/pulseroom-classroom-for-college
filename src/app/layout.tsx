import { cache } from 'react';
import type { Metadata } from 'next';
import 'katex/dist/katex.min.css';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { getPublicAppSettings } from '@/lib/settings';

const getCachedAppSettings = cache(getPublicAppSettings);

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getCachedAppSettings();
  return {
    title: `${settings.appName} · ${settings.tagline}`,
    description:
      'Real-time interactive lectures, live quizzes, weighted word clouds, 3D embeds, study library, and student notes.',
  };
}

const themeInitScript = `
(function() {
  try {
    var t = localStorage.getItem('classroom-theme');
    if (t === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await getCachedAppSettings();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {settings.googleSiteVerification ? (
          <meta
            name="google-site-verification"
            content={settings.googleSiteVerification}
          />
        ) : null}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="font-sans antialiased bg-[var(--canvas)] text-[var(--text-primary)]">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
