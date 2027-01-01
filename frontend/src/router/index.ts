import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

import AdminLayout from '@/layouts/AdminLayout.vue'
import CashierLayout from '@/layouts/CashierLayout.vue'
import { i18n } from '@/locales'
import { useAuthStore } from '@/stores/authStore'
import { authGuard } from '@/router/guard'

import './meta'

/**
 * Pages are lazy-loaded, so each view is its own chunk. Layouts are parent
 * routes: AdminLayout (sidebar back office) and CashierLayout (full-screen
 * POS). The global guard restores cookie sessions and checks route roles.
 */
export const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: 'auth.loginTitle', public: true },
  },
  {
    path: '/pos',
    component: CashierLayout,
    meta: { roles: ['ADMIN', 'CASHIER'] },
    children: [
      {
        path: '',
        name: 'pos',
        component: () => import('@/views/PosView.vue'),
        meta: { title: 'nav.pos' },
      },
      {
        // Every sale, newest first; a row opens its receipt.
        path: 'sales',
        name: 'posSales',
        component: () => import('@/views/SalesHistoryView.vue'),
        meta: { title: 'nav.salesHistory', padded: true },
      },
      {
        // The same Stock page, view only (StockView reads the route name): every location's stock.
        path: 'stock',
        name: 'posStock',
        component: () => import('@/views/StockView.vue'),
        meta: { title: 'nav.stock', padded: true },
      },
      {
        // The cashier requests, cancels and receives WH_B → SHOP_C transfers here.
        path: 'transfers',
        name: 'posTransfers',
        component: () => import('@/views/TransfersView.vue'),
        meta: { title: 'nav.transfers', padded: true },
      },
      {
        path: 'transfers/new',
        name: 'posTransferNew',
        component: () => import('@/views/TransferCreateView.vue'),
        meta: { title: 'transfers.create.titleRequest', padded: true, nav: 'posTransfers' },
      },
      {
        // A received transfer opens on its own page.
        path: 'transfers/:id(\\d+)',
        name: 'posTransferDetail',
        component: () => import('@/views/TransferDetailView.vue'),
        meta: { title: 'nav.transfers', padded: true, nav: 'posTransfers' },
      },
      {
        // Cashiers search and register members from the POS workspace.
        path: 'members',
        name: 'posMembers',
        component: () => import('@/views/MembersView.vue'),
        meta: { title: 'nav.members', padded: true },
      },
      {
        path: 'members/:id',
        name: 'posMemberDetail',
        component: () => import('@/views/MemberDetailView.vue'),
        meta: { title: 'members.detailTitle', padded: true, nav: 'posMembers' },
      },
      { path: 'debts', redirect: { name: 'posMembers' } },
      {
        path: 'settings',
        name: 'posSettings',
        component: () => import('@/views/PosSettingsView.vue'),
        meta: { title: 'nav.settings', padded: true },
      },
    ],
  },
  {
    path: '/',
    component: AdminLayout,
    meta: { roles: ['ADMIN'] },
    children: [
      { path: '', name: 'home', redirect: { name: 'dashboard' } },
      {
        path: 'dashboard',
        name: 'dashboard',
        component: () => import('@/views/DashboardView.vue'),
        meta: { title: 'nav.dashboard' },
      },
      {
        // The cashier's Sales history page (posSales), in the back office too.
        path: 'sales',
        name: 'salesHistory',
        component: () => import('@/views/SalesHistoryView.vue'),
        meta: { title: 'nav.salesHistory' },
      },
      {
        path: 'products',
        name: 'products',
        component: () => import('@/views/ProductsView.vue'),
        meta: { title: 'nav.products' },
      },
      {
        path: 'categories',
        name: 'categories',
        component: () => import('@/views/CategoriesView.vue'),
        meta: { title: 'nav.categories' },
      },
      {
        path: 'units',
        name: 'units',
        component: () => import('@/views/UnitsView.vue'),
        meta: { title: 'nav.units' },
      },
      {
        path: 'suppliers',
        name: 'suppliers',
        component: () => import('@/views/SuppliersView.vue'),
        meta: { title: 'nav.suppliers' },
      },
      {
        path: 'stock',
        name: 'stock',
        component: () => import('@/views/StockView.vue'),
        meta: { title: 'nav.stock', stickyPage: true },
      },
      {
        path: 'stock/history',
        name: 'stockHistory',
        component: () => import('@/views/StockHistoryView.vue'),
        meta: { title: 'nav.stockHistory', nav: 'stock', stickyPage: true },
      },
      {
        path: 'transfers',
        name: 'transfers',
        component: () => import('@/views/TransfersView.vue'),
        meta: { title: 'nav.transfers' },
      },
      {
        // ?mode=send: send without a request (admin).
        path: 'transfers/new',
        name: 'transferNew',
        component: () => import('@/views/TransferCreateView.vue'),
        meta: { title: 'transfers.create.titleRequest', nav: 'transfers' },
      },
      {
        // A received transfer opens on its own page.
        path: 'transfers/:id(\\d+)',
        name: 'transferDetail',
        component: () => import('@/views/TransferDetailView.vue'),
        meta: { title: 'nav.transfers', nav: 'transfers' },
      },
      {
        path: 'members',
        name: 'members',
        component: () => import('@/views/MembersView.vue'),
        meta: { title: 'nav.members' },
      },
      {
        path: 'members/:id',
        name: 'memberDetail',
        component: () => import('@/views/MemberDetailView.vue'),
        meta: { title: 'members.detailTitle', nav: 'members' },
      },
      { path: 'debts', redirect: { name: 'members' } },
      {
        path: 'reports',
        name: 'reports',
        component: () => import('@/views/ReportsView.vue'),
        // Not in the sidebar since 2026-12-28: opened from the Dashboard's links.
        meta: { title: 'nav.reports', nav: 'dashboard' },
      },
      {
        path: 'users',
        name: 'users',
        component: () => import('@/views/UsersView.vue'),
        meta: { title: 'nav.users' },
      },
      {
        // The audit log: who did what, and when.
        path: 'activity',
        name: 'activity',
        component: () => import('@/views/ActivityView.vue'),
        meta: { title: 'nav.activity' },
      },
      {
        path: 'settings',
        name: 'settings',
        component: () => import('@/views/SettingsView.vue'),
        meta: { title: 'nav.settings' },
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: { name: 'dashboard' } },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach((to) => authGuard(to, useAuthStore()))

router.afterEach((to) => {
  const appName = i18n.global.t('app.name')
  document.title = to.meta.title ? `${i18n.global.t(to.meta.title)} · ${appName}` : appName
})

export default router
