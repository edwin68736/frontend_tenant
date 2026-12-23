import api from './api'

export interface GlobalAnnouncement {
  id: number
  revision: number
  title: string
  body_html: string
}

export const announcementsService = {
  /** Aviso global vigente de la central para este producto (null si no hay). Sin permiso de rol: lo ve todo usuario. */
  getActive: (product: 'tukifac' | 'tukichef'): Promise<GlobalAnnouncement | null> =>
    api
      .get<{ announcement: GlobalAnnouncement | null }>('/api/announcements/active', { params: { product } })
      .then((r) => r.data.announcement ?? null),
}
