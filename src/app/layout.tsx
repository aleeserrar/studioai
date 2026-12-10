import type { Metadata, Viewport } from 'next'
import './globals.css'
import { AppProvider } from '@/components/AppProvider'
import { Header } from '@/components/Header'

export const metadata: Metadata = {
  title: { default: 'StudioAI — ton assistant IA', template: '%s · StudioAI' },
  applicationName: 'StudioAI',
  description: 'StudioAI : un assistant IA animé qui répond, cherche sur le web et donne un avis argumenté sur tes designs. Avec ton propre avatar.',
}

export const viewport: Viewport = { themeColor: '#fffaf2' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh font-sans antialiased">
        <AppProvider>
          <Header />
          {children}
        </AppProvider>
      </body>
    </html>
  )
}
