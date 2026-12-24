declare module 'torrent-stream' {
  import type { EventEmitter } from 'events'
  import type { Readable } from 'stream'

  export interface TorrentStreamFile {
    name: string
    path: string
    length: number
    offset: number
    select: () => void
    deselect: () => void
    createReadStream: (opts?: { start?: number; end?: number }) => Readable
  }

  export interface TorrentStreamSwarm {
    downloaded: number
    uploaded: number
    downloadSpeed: () => number
    uploadSpeed: () => number
    wires: Array<{ peerChoking?: boolean }>
  }

  export interface TorrentStreamBitfield {
    get: (index: number) => boolean
  }

  export interface TorrentStreamEngine extends EventEmitter {
    files: TorrentStreamFile[]
    store: {
      put: (index: number, data: Buffer, cb?: (err?: Error | null) => void) => void
    } | null
    swarm: TorrentStreamSwarm
    bitfield?: TorrentStreamBitfield | null
    torrent?: {
      infoHash?: string
      name?: string
      pieceLength?: number
      length?: number
      pieces?: string[]
    }
    destroy: (cb?: (err?: Error | null) => void) => void
    remove: (keepPieces: boolean, cb?: () => void) => void
  }

  export interface TorrentStreamOptions {
    connections?: number
    uploads?: number
    tmp?: string
    path?: string
    verify?: boolean
    dht?: boolean
    tracker?: boolean
    trackers?: string[]
  }

  function torrentStream(
    magnetOrTorrent: string | Buffer,
    opts?: TorrentStreamOptions
  ): TorrentStreamEngine

  export default torrentStream
}
