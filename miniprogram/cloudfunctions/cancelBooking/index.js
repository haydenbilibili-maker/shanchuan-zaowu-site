// cloudfunctions/cancelBooking/index.js
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

/** 预约开始时刻：日期时间都是北京时间（云函数默认 UTC，直接 new Date 会差 8 小时）；没写时间按当天 0 点 */
function bookingStartMs(date, time) {
  const d = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(String(date || '').trim());
  if (!d) return NaN;
  const t = /(\d{1,2}):(\d{2})/.exec(String(time || '')) || [];
  return Date.UTC(+d[1], +d[2] - 1, +d[3], +(t[1] || 0) - 8, +(t[2] || 0));
}

/**
 * 取消预约
 * @param {Object} event - 事件参数
 * @param {string} event.bookingId - 预约ID
 * @param {string} event.reason - 取消原因（可选）
 */
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { bookingId, reason } = event;

  if (!bookingId) {
    return { success: false, msg: '预约ID不能为空' };
  }

  try {
    // 1. 查询预约信息
    const bookingRes = await db.collection('bookings').doc(bookingId).get();
    const booking = bookingRes.data;

    if (!booking) {
      return { success: false, msg: '预约不存在' };
    }

    // 2. 验证权限
    if (booking._openid !== openid) {
      return { success: false, msg: '无权限取消' };
    }

    // 3. 验证状态
    if (booking.status !== 'confirmed') {
      return { success: false, msg: '该预约无法取消' };
    }

    // 4. 检查取消规则（提前X小时可免费取消）
    const hoursDiff = (bookingStartMs(booking.date, booking.time) - Date.now()) / (1000 * 60 * 60);
    
    const FREE_CANCEL_HOURS = 24; // 提前24小时可免费取消
    const canFreeCancel = hoursDiff >= FREE_CANCEL_HOURS;
    
    let refundAmount = 0;
    let cancelFee = 0;
    
    if (canFreeCancel) {
      // 免费取消，全额退款
      refundAmount = booking.price || 0;
    } else {
      // 收取取消手续费（20%）
      cancelFee = (booking.price || 0) * 0.2;
      refundAmount = (booking.price || 0) - cancelFee;
    }

    // 5. 更新预约状态：条件更新 confirmed → cancelled，并发/重复取消只有一次生效，名额也只归还这一次
    const held = booking.activityId ? Math.max(0, parseInt(booking.seatHeld, 10) || 0) : 0;
    const upd = await db.collection('bookings').where({ _id: bookingId, status: 'confirmed' }).update({
      data: {
        status: 'cancelled',
        cancelTime: db.serverDate(),
        cancelReason: reason || '用户主动取消',
        refundAmount: refundAmount,
        cancelFee: cancelFee,
        ...(held ? { seatReleased: true } : {})
      }
    });
    if (!upd || !upd.stats || upd.stats.updated !== 1) {
      return { success: false, msg: '该预约无法取消' };
    }
    if (held) {
      await db.collection('activities').doc(booking.activityId).update({ data: { remain: db.command.inc(held) } })
        .catch((e) => console.error('归还活动名额失败:', booking.activityId, e));
    }

    // 6. 如果涉及退款，记录退款信息（需要对接支付系统）
    if (refundAmount > 0 && booking.price > 0) {
      // 这里可以调用支付退款接口
      // await refundPayment(booking.orderId, refundAmount);
      
      // 记录退款记录
      await db.collection('refunds').add({
        data: {
          bookingId: bookingId,
          amount: refundAmount,
          fee: cancelFee,
          status: 'pending',
          createTime: db.serverDate()
        }
      });
    }

    // 7. 发送取消提醒（云端互调用 cloud.callFunction；云函数里没有 wx 全局）。失败只记日志，不影响取消结果
    try {
      const r = await cloud.callFunction({
        name: 'sendBookingReminder',
        data: { type: 'cancelled', bookingId }
      });
      if (!r || !r.result || r.result.success !== true) {
        console.error('发送取消提醒失败:', bookingId, r && r.result);
      }
    } catch (err) {
      console.error('发送取消提醒失败:', bookingId, err);
    }

    return {
      success: true,
      // 免费预约没有款项，不提退款
      msg: !(booking.price > 0)
        ? '预约已取消'
        : canFreeCancel ? '取消成功，全额退款' : `取消成功，退款${refundAmount.toFixed(2)}元（扣除手续费${cancelFee.toFixed(2)}元）`,
      refundAmount: refundAmount,
      cancelFee: cancelFee
    };
  } catch (err) {
    console.error('取消预约失败:', err);
    return { success: false, msg: '取消失败', error: err.message };
  }
};








