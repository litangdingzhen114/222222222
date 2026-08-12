const baseUser = require('../data/user');
const {
  coupons,
  defaultLists,
  defaultProfile,
  pointTasks
} = require('../data/mineFeatures');

const STORAGE_KEY = 'hailin_user_center';
const CLIENT_ID_KEY = 'hailin_client_id';
const STORAGE_SCHEMA_VERSION = 2;
const LEGACY_AVATAR_URLS = new Set(['/assets/tabbar/mine-active.png']);
const memoryStore = {};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function wxReady() {
  return typeof wx !== 'undefined' && wx && wx.getStorageSync && wx.setStorageSync;
}

function readStorage() {
  if (wxReady()) {
    try {
      return wx.getStorageSync(STORAGE_KEY);
    } catch (error) {
      return null;
    }
  }
  return memoryStore[STORAGE_KEY] || null;
}

function writeStorage(value) {
  if (wxReady()) {
    wx.setStorageSync(STORAGE_KEY, value);
    return;
  }
  memoryStore[STORAGE_KEY] = value;
}

function removeStorage() {
  if (wxReady() && wx.removeStorageSync) {
    wx.removeStorageSync(STORAGE_KEY);
    return;
  }
  delete memoryStore[STORAGE_KEY];
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatDateTime(date) {
  return `${formatDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function createDefaultState() {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    profile: clone(defaultProfile),
    notes: clone(defaultLists.notes),
    favorites: clone(defaultLists.favorites),
    likes: clone(defaultLists.likes),
    coupons: clone(coupons),
    points: 0,
    completedTasks: {},
    checkinDate: '',
    checkinHistory: [],
    orders: [],
    verifications: [],
    cooperationLeads: []
  };
}

function normalizeState(rawState) {
  const defaults = createDefaultState();
  const raw = rawState && typeof rawState === 'object' ? rawState : {};
  if (raw.schemaVersion !== STORAGE_SCHEMA_VERSION) return defaults;
  const rawAvatarUrl = String((raw.profile && raw.profile.avatarUrl) || '').trim();
  const avatarUrl = !rawAvatarUrl || LEGACY_AVATAR_URLS.has(rawAvatarUrl)
    ? defaults.profile.avatarUrl
    : rawAvatarUrl;

  return {
    ...defaults,
    ...raw,
    profile: {
      ...defaults.profile,
      ...(raw.profile || {}),
      avatarText: String((raw.profile && raw.profile.avatarText) || '').trim().slice(0, 2),
      avatarUrl
    },
    notes: Array.isArray(raw.notes) ? raw.notes : defaults.notes,
    favorites: Array.isArray(raw.favorites) ? raw.favorites : defaults.favorites,
    likes: Array.isArray(raw.likes) ? raw.likes : defaults.likes,
    coupons: Array.isArray(raw.coupons) ? raw.coupons : defaults.coupons,
    completedTasks: raw.completedTasks || defaults.completedTasks,
    checkinHistory: Array.isArray(raw.checkinHistory) ? raw.checkinHistory : defaults.checkinHistory,
    orders: Array.isArray(raw.orders) ? raw.orders : defaults.orders,
    verifications: Array.isArray(raw.verifications) ? raw.verifications : defaults.verifications,
    cooperationLeads: Array.isArray(raw.cooperationLeads) ? raw.cooperationLeads : defaults.cooperationLeads
  };
}

function loadUserCenter() {
  const raw = readStorage();
  const state = normalizeState(raw);
  if (!raw || raw.schemaVersion !== STORAGE_SCHEMA_VERSION) {
    writeStorage(state);
  }
  return state;
}

function randomText() {
  return Math.random().toString(36).slice(2, 8);
}

function getClientId() {
  const existing = wxReady() ? wx.getStorageSync(CLIENT_ID_KEY) : memoryStore[CLIENT_ID_KEY];
  if (existing) return existing;
  const clientId = `client-${Date.now()}-${randomText()}`;
  if (wxReady()) {
    wx.setStorageSync(CLIENT_ID_KEY, clientId);
  } else {
    memoryStore[CLIENT_ID_KEY] = clientId;
  }
  return clientId;
}

function saveUserCenter(state) {
  const normalized = normalizeState(state);
  writeStorage(normalized);
  return normalized;
}

function resetUserCenter() {
  removeStorage();
  if (wxReady() && wx.removeStorageSync) {
    wx.removeStorageSync(CLIENT_ID_KEY);
  } else {
    delete memoryStore[CLIENT_ID_KEY];
  }
  const state = createDefaultState();
  writeStorage(state);
  return state;
}

function migrateUserCenter() {
  const state = normalizeState(readStorage());
  writeStorage(state);
  return state;
}

function getStats(state = loadUserCenter()) {
  return {
    notes: state.notes.length,
    favorites: state.favorites.length,
    likes: state.likes.length
  };
}

function favoriteKey(item) {
  return item.targetUrl || `${item.type || 'item'}:${item.id || item.title}`;
}

function isFavorite(targetUrl) {
  const state = loadUserCenter();
  return state.favorites.some((item) => item.targetUrl === targetUrl);
}

function toggleFavorite(payload) {
  const state = loadUserCenter();
  const favorite = {
    id: payload.id || `fav-${Date.now()}`,
    title: String(payload.title || '').trim(),
    summary: String(payload.summary || '').trim(),
    targetUrl: payload.targetUrl || '',
    createdAt: formatDateTime(new Date())
  };
  const key = favoriteKey(favorite);
  const index = state.favorites.findIndex((item) => favoriteKey(item) === key);
  if (index >= 0) {
    state.favorites.splice(index, 1);
    saveUserCenter(state);
    return { favorite: false, count: state.favorites.length };
  }
  state.favorites.unshift(favorite);
  if (state.favorites.length >= 3) state.completedTasks.favorite = true;
  saveUserCenter(state);
  return { favorite: true, count: state.favorites.length };
}

function getMergedUser(user = baseUser) {
  const state = loadUserCenter();
  const stats = getStats(state);

  return {
    ...user,
    nickname: state.profile.nickname,
    avatarText: state.profile.avatarText,
    avatarUrl: state.profile.avatarUrl,
    contact: state.profile.contact,
    intro: state.profile.intro,
    stats: user.stats.map((item) => ({
      ...item,
      value: stats[item.id] || 0
    }))
  };
}

function saveProfile(profile) {
  const state = loadUserCenter();
  state.profile = {
    ...state.profile,
    ...profile,
    nickname: String(profile.nickname || state.profile.nickname).trim() || defaultProfile.nickname,
    avatarText: String(profile.avatarText || state.profile.avatarText || '').trim().slice(0, 2),
    avatarUrl: String(profile.avatarUrl || state.profile.avatarUrl || defaultProfile.avatarUrl || '').trim()
  };
  if (!state.completedTasks.profile) {
    state.completedTasks.profile = true;
    state.points += 10;
  }
  return saveUserCenter(state);
}

function publishNote(payload) {
  const state = loadUserCenter();
  const content = String(payload.content || '').trim();
  const createdAt = formatDateTime(new Date());
  const note = {
    id: `note-${Date.now()}`,
    title: String(payload.title || '').trim(),
    topic: payload.topic || '村野寻迹游记',
    summary: content.length > 64 ? `${content.slice(0, 64)}...` : content,
    content,
    imagePath: payload.imagePath || '',
    createdAt
  };

  state.notes.unshift(note);
  state.points += 8;
  state.completedTasks.publish = true;
  saveUserCenter(state);
  return note;
}

function addOrder(featureId, payload) {
  const state = loadUserCenter();
  const order = {
    id: `order-${Date.now()}`,
    featureId,
    status: '已提交',
    createdAt: formatDateTime(new Date()),
    ...payload
  };

  state.orders.unshift(order);
  state.points += 12;
  state.completedTasks.booking = true;
  saveUserCenter(state);
  return order;
}

function updateOrder(orderId, patch) {
  const state = loadUserCenter();
  const index = state.orders.findIndex((item) => item.id === orderId || item.remoteId === orderId);
  if (index === -1) return null;
  state.orders[index] = {
    ...state.orders[index],
    ...patch
  };
  saveUserCenter(state);
  return state.orders[index];
}

function claimCoupon(couponId) {
  const state = loadUserCenter();
  const coupon = state.coupons.find((item) => item.id === couponId);
  if (!coupon) return { ok: false, message: '优惠券不存在' };
  if (coupon.status !== '可领取') return { ok: false, message: '这张券已处理过' };

  coupon.status = '已领取';
  saveUserCenter(state);
  return { ok: true, coupon };
}

function useCoupon(couponId) {
  const state = loadUserCenter();
  const coupon = state.coupons.find((item) => item.id === couponId);
  if (!coupon) return { ok: false, message: '优惠券不存在' };
  if (coupon.status === '已使用') return { ok: false, message: '这张券已使用' };

  coupon.status = '已使用';
  saveUserCenter(state);
  return { ok: true, coupon };
}

function completePointTask(taskId) {
  const state = loadUserCenter();
  const task = pointTasks.find((item) => item.id === taskId);
  if (!task) return { ok: false, message: '任务不存在' };
  if (state.completedTasks[taskId]) {
    return { ok: false, message: '任务已完成', points: state.points };
  }

  state.completedTasks[taskId] = true;
  state.points += task.points;
  saveUserCenter(state);
  return { ok: true, task, points: state.points };
}

function checkIn(dateText = formatDate(new Date())) {
  const state = loadUserCenter();
  if (state.checkinDate === dateText) {
    return { ok: false, message: '今天已经签到', points: state.points };
  }

  state.checkinDate = dateText;
  state.points += 5;
  state.checkinHistory.unshift({
    id: `checkin-${Date.now()}`,
    date: dateText,
    points: 5
  });
  saveUserCenter(state);
  return { ok: true, points: state.points };
}

function recordVerification(payload) {
  const state = loadUserCenter();
  const verification = {
    id: `verify-${Date.now()}`,
    status: '核销成功',
    createdAt: formatDateTime(new Date()),
    ...payload
  };

  state.verifications.unshift(verification);
  saveUserCenter(state);
  return verification;
}

function addCooperationLead(payload) {
  const state = loadUserCenter();
  const lead = {
    id: `lead-${Date.now()}`,
    status: '已提交',
    createdAt: formatDateTime(new Date()),
    ...payload
  };

  state.cooperationLeads.unshift(lead);
  saveUserCenter(state);
  return lead;
}

function decorateTasks(state = loadUserCenter()) {
  return pointTasks.map((task) => ({
    ...task,
    done: Boolean(state.completedTasks[task.id])
  }));
}

module.exports = {
  addCooperationLead,
  addOrder,
  checkIn,
  claimCoupon,
  completePointTask,
  decorateTasks,
  getClientId,
  formatDate,
  getMergedUser,
  getStats,
  isFavorite,
  loadUserCenter,
  migrateUserCenter,
  publishNote,
  recordVerification,
  resetUserCenter,
  saveProfile,
  saveUserCenter,
  toggleFavorite,
  updateOrder,
  useCoupon
};
