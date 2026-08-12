const { getClientId, migrateUserCenter } = require('./utils/userCenter');
const { ensureSession } = require('./services/session');

App({
  globalData: {
    appName: '村野寻迹',
    villageName: '村野寻迹'
  },

  onLaunch() {
    wx.setStorageSync('hailin_app_ready', true);
    migrateUserCenter();
    getClientId();
    ensureSession().catch((error) => {
      console.warn('hailin session init failed', error);
    });
  }
});
