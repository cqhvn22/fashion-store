import { refreshShopping, shoppingScope, useShoppingSync } from '../services/shoppingSync';
import { AdminMessenger } from '../features/admin/AdminMessenger';
import { AdminSeasons } from '../features/admin/AdminSeasons';
import { SeasonPage } from '../features/season/SeasonComponents';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { MainLayout, AdminLayout } from '../components/layout';
import { HomePage, CatalogPage, ProductDetailPage } from '../features/catalog/CatalogPages';
import { LoginPage, RegisterPage, VerifyEmailPage, ForgotPasswordPage } from '../features/auth/AuthPages';
import { QrApprovalPage } from '../features/auth/QrLogin';
import { QrScanPage } from '../features/auth/QrScanPage';
import { CartPage, CheckoutPage, PaymentReturnPage, SuccessPage } from '../features/checkout/CheckoutPages';
import {
  AddressesPage,
  OrderDetailPage,
  OrdersPage,
  ProfilePage,
  WishlistPage,
} from '../features/account/AccountPages';
import {
  AdminCategories,
  AdminBanners,
  AdminConversations,
  AdminDashboard,
  AdminInventory,
  AdminKnowledge,
  AdminOrderDetail,
  AdminOrders,
  AdminProductForm,
  AdminProducts,
  AdminReports,
  AdminUsers,
} from '../features/admin/AdminPages';
import { AdminPromotions } from '../features/admin/AdminPromotions';
import { AdminLoyalty } from '../features/admin/AdminLoyalty';
import { AdminReviews } from '../features/admin/AdminReviews';
import { AdminHomeCategories } from '../features/admin/AdminHomeCategories';
import { AdminEmailCampaigns } from '../features/admin/AdminEmailCampaigns';
import { NewsletterUnsubscribe } from '../features/account/NewsletterUnsubscribe';
import { ChatPage } from '../features/chat/ChatWidget';
import { ContentPage, StatusPage } from '../features/content/ContentPages';
import { useAuthStore } from '../stores/authStore';
import { hasAccessToken, useDbAuth } from '../services/httpClient';
import { httpClient } from '../services/httpClient';
import { useQuery } from '@tanstack/react-query';
import type { User } from '../types/models';
import { useEffect, useLayoutEffect } from 'react';
function ShoppingRoutes() {
  const admin = useAuthStore(state => state.user?.role === 'ADMIN');
  return admin ? <Navigate to="/admin" replace /> : <Outlet />;
}

function ProtectedRoute({
  admin = false,
  children,
}: {
  admin?: boolean;
  children: React.ReactNode;
}) {
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const roleCheck = useQuery({
    queryKey: ['verified-admin-role', user?.id],
    queryFn: async () => (await httpClient.get<{ data: User }>('/users/me')).data.data.role,
    enabled: admin && useDbAuth && user?.role === 'ADMIN',
    staleTime: 0,
    refetchOnMount: 'always',
  });
  if (!user || (useDbAuth && !hasAccessToken()))
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  if (admin && user.role !== 'ADMIN') return <Navigate to="/403" replace />;
  if (admin && useDbAuth) {
    if (roleCheck.isPending || roleCheck.isFetching)
      return <div className="min-h-screen grid place-items-center text-slate-600">Đang kiểm tra quyền truy cập...</div>;
    if (roleCheck.isError || roleCheck.data !== 'ADMIN') return <Navigate to="/403" replace />;
  }
  return children;
}
export function App() {
  const location = useLocation();
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [location.pathname, location.search]);
  const inAdmin = /^\/admin(?:\/|$)/i.test(location.pathname);
  useLayoutEffect(() => { shoppingScope.setState({ active: !inAdmin }); }, [inAdmin]);
  const shopping = useShoppingSync();
  const ready = useAuthStore((state) => state.ready);
  const restoreAuth = useAuthStore((state) => state.restoreAuth);
  useEffect(() => {
    void restoreAuth();
    const ended = () => useAuthStore.setState({ user: null, ready: true });
    window.addEventListener('fashionhub-auth-expired', ended);
    return () => window.removeEventListener('fashionhub-auth-expired', ended);
  }, [restoreAuth]);
  if (!ready || (!inAdmin && shopping.loading)) return <div className="min-h-screen grid place-items-center text-slate-600">Đang mở cửa hàng...</div>;
  return (
    <>
    {!inAdmin && shopping.failed && <div role="alert" className="fixed bottom-4 left-4 z-50 max-w-xs bg-white border p-3 shadow-md text-sm">
      Chưa đồng bộ được giỏ hàng và yêu thích. <button className="underline text-brand" onClick={() => void refreshShopping()}>Thử lại</button>
    </div>}
    <Routes>
      <Route element={<MainLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/seasons/:season?" element={<SeasonPage />} />
        <Route path="/products" element={<CatalogPage />} />
        <Route path="/products/:slug" element={<ProductDetailPage />} />
        <Route path="/search" element={<CatalogPage mode="search" />} />
        <Route path="/categories/:slug" element={<CatalogPage mode="category" />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login/qr" element={<QrApprovalPage />} />
        <Route path="/login/qr/scan" element={<QrScanPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/newsletter/unsubscribe" element={<NewsletterUnsubscribe />} />
        <Route
          path="/account/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route element={<ShoppingRoutes />}>
          <Route path="/cart" element={<CartPage />} />
          <Route
            path="/checkout"
            element={
              <ProtectedRoute>
                <CheckoutPage key={location.search} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/checkout/success/:orderId"
            element={
              <ProtectedRoute>
                <SuccessPage />
              </ProtectedRoute>
            }
          />
          <Route path="/payment/success" element={<ProtectedRoute><PaymentReturnPage /></ProtectedRoute>} />
          <Route path="/payment/cancel" element={<ProtectedRoute><PaymentReturnPage cancelled /></ProtectedRoute>} />
          <Route
            path="/account/addresses"
            element={
              <ProtectedRoute>
                <AddressesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/orders"
            element={
              <ProtectedRoute>
                <OrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/orders/:orderId"
            element={
              <ProtectedRoute>
                <OrderDetailPage />
              </ProtectedRoute>
            }
          />
          <Route path="/wishlist" element={<WishlistPage />} />
        </Route>
        <Route path="/ai-assistant" element={<ChatPage />} />
        <Route path="/about" element={<ContentPage name="about" />} />
        <Route path="/contact" element={<ContentPage name="contact" />} />
        <Route path="/policies/shipping" element={<ContentPage name="shipping" />} />
        <Route path="/policies/returns" element={<ContentPage name="returns" />} />
        <Route path="/policies/privacy" element={<ContentPage name="privacy" />} />
        <Route path="/policies/terms" element={<ContentPage name="terms" />} />
        <Route path="/size-guide" element={<ContentPage name="size-guide" />} />
        <Route path="/403" element={<StatusPage code="403" />} />
        <Route path="/404" element={<StatusPage code="404" />} />
        <Route path="/500" element={<StatusPage code="500" />} />
        <Route path="*" element={<StatusPage code="404" />} />
      </Route>
      <Route
        path="/admin"
        element={
          <ProtectedRoute admin>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="products" element={<AdminProducts />} />
        <Route path="promotions" element={<AdminPromotions />} />
        <Route path="loyalty" element={<AdminLoyalty />} />
        <Route path="products/create" element={<AdminProductForm />} />
        <Route path="products/:id/edit" element={<AdminProductForm />} />
        <Route path="categories" element={<AdminCategories />} />
        <Route path="home-categories" element={<AdminHomeCategories />} />
        <Route path="email" element={<AdminEmailCampaigns />} />
        <Route path="seasons" element={<AdminSeasons />} />
        <Route path="banners" element={<AdminBanners />} />
        <Route path="inventory" element={<AdminInventory />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="reviews" element={<AdminReviews />} />
        <Route path="orders/:orderId" element={<AdminOrderDetail />} />
        <Route path="knowledge" element={<AdminKnowledge />} />
        <Route path="messenger" element={<AdminMessenger />} />
        <Route path="ai-conversations" element={<AdminConversations />} />
        <Route path="reports" element={<AdminReports />} />
        <Route path="users" element={<AdminUsers />} />
      </Route>
    </Routes>
    </>
  );
}
