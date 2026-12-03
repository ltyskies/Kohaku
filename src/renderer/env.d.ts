import type { KohakuApi } from '@shared/types'

declare global {
  interface Window {
    api: KohakuApi
  }
}

export {}
