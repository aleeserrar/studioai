'use client'
import { Suspense } from 'react'
import { ReportView } from '@/components/ReportView'

export default function ViewReport() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-muted">…</div>}>
      <ReportView />
    </Suspense>
  )
}
