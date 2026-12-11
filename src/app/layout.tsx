import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { AppProvider } from '@/components/AppProvider'
import { Sidebar } from '@/components/Header'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'StudioAI — ton assistant IA', template: '%s · StudioAI' },
  applicationName: 'StudioAI',
  description: 'StudioAI : un assistant IA animé qui répond, cherche sur le web et donne un avis argumenté sur tes designs. Avec ton propre avatar.',
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f7f8' },
    { media: '(prefers-color-scheme: dark)', color: '#18181b' },
  ],
}

// Applies the saved theme (light, dark, or the system's) before the first paint, so the page never flashes.
const THEME = `try{var t=localStorage.getItem('studioai.theme')||'system';if(t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body className="min-h-dvh font-sans text-[14px] antialiased">
        <AppProvider>
          <div className="flex min-h-dvh flex-col md:flex-row">
            <Sidebar />
            <div className="min-w-0 flex-1">{children}</div>
          </div>
        </AppProvider>
      </body>
    </html>
  )
}
