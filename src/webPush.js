import { supabase } from './supabaseClient';

export function supportsWebPush() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function decodeKey(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), c => c.charCodeAt(0));
}

export async function enableWebPush() {
  if (!supportsWebPush()) throw new Error('PUSH_UNSUPPORTED');
  const key = process.env.REACT_APP_VAPID_PUBLIC_KEY;
  if (!key) throw new Error('PUSH_NOT_CONFIGURED');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('PUSH_PERMISSION_DENIED');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('PUSH_LOGIN_REQUIRED');
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (!registration?.active) throw new Error('PUSH_WORKER_NOT_READY');
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(key) });
  const { endpoint, keys } = subscription.toJSON();
  const { error } = await supabase.from('web_push_subscriptions').upsert({
    user_id: user.id, endpoint, p256dh: keys.p256dh, auth_key: keys.auth
  }, { onConflict: 'user_id,endpoint' });
  if (error) throw error;
  return true;
}

export async function disableWebPush() {
  if (!supportsWebPush()) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('PUSH_LOGIN_REQUIRED');
  const { error } = await supabase.from('web_push_subscriptions').delete().eq('user_id', user.id).eq('endpoint', subscription.endpoint);
  if (error) throw error;
  await subscription.unsubscribe();
}
