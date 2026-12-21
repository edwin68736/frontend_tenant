import { TUKIFAC_VERSION, TUKIFAC_VERSION_CODE } from '@/lib/appVersion'
import { getCentralApiOrigin } from '@/config/apiBaseUrl'

/** Producto en la central (app_releases.product). */
export const UPDATE_PRODUCT = 'tukifac'
/** Nombre que se muestra al usuario. */
export const UPDATE_APP_NAME = 'Tukifac'
/** Versión instalada (la misma que muestra AppVersionBadge). */
export const CURRENT_APP_VERSION = TUKIFAC_VERSION
/** versionCode instalado según el manifiesto (respaldo de App.getInfo en Android). */
export const CURRENT_APP_VERSION_CODE = TUKIFAC_VERSION_CODE
/** Origen de la API central (la misma que usa la app para vincular la empresa por RUC). */
export const getUpdatesApiOrigin = (): string => getCentralApiOrigin()
