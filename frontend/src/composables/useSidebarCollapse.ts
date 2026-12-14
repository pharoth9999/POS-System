import { ref, watch } from 'vue'

const STORAGE_KEY = 'pos.sidebarCollapsed'

function read(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

/**
 * Whether the desktop sidebar is closed to icons only. One setting for the admin and
 * cashier screens, remembered across reloads (the mobile drawer always shows labels).
 */
export function useSidebarCollapse() {
  const collapsed = ref(read())
  watch(collapsed, (value) => {
    try {
      localStorage.setItem(STORAGE_KEY, String(value))
    } catch {
      // Storage blocked (private mode): the choice lasts until reload.
    }
  })
  return { collapsed }
}
