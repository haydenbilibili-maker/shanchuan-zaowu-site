// cloudfunctions/updateBooking/index.js
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const { getDefaultRules, isDateClosed, slotCapacity } = require('./bookingRules');

const SLOT_TYPES = ['museum_visit', 'custom_confirm', 'pet_intake'];

/** 预约开始时刻：日期时间都是北京时间（云函数默认 UTC，直接 new Date 会差 8 小时） */
function bookingStartMs(date, time) {
  const d = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(String(date || '').trim());
  const t = /(\d{1,2}):(\d{2})/.exec(String(time || ''));
  if (!d || !t) return NaN;
  return Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1] - 8, +t[2]);
}

/** 与 createBooking 同口径：闭馆日与时段名额（不计本单自己）；规则读取失败不拦 */
async function slotProblem(booking, bookingId, date, time) {
  if (!SLOT_TYPES.includes(booking.type) || !booking.storeId) return '';
  try {
    const res = await db.collection('store_booking_rules').where({ storeId: booking.storeId }).limit(1).get();
    const defaults = getDefaultRules(booking.storeId);
    const row = (res.data && res.data[0]) || {};
    const rules = {
      ...defaults,
      ...row,
      visitSlots: row.visitSlots && row.visitSlots.length ? row.visitSlots : defaults.visitSlots,
      weekendClosed: false
    };
    if (isDateClosed(rules, date)) return '所选日期不可预约';
    const usedRes = await db.collection('bookings').where({
      storeId: booking.storeId,
      date,
      time,
      status: db.command.in(['confirmed', 'pending'])
    }).limit(200).get();
    const used = (usedRes.data || [])
      .filter((b) => b._id !== bookingId)
      .reduce((n, b) => n + (Number(b.people) || 1), 0);
    if (used + (Number(booking.people) || 1) > slotCapacity(rules, time)) return '该时段名额已满，请选择其他时间';
  } catch (e) {
    console.warn('updateBooking slot check skipped', e && e.message);
  }
  return '';
}

/**
 * 更新预约（改期）
 * @param {Object} event - 事件参数
 * @param {string} event.bookingId - 预约ID
 * @param {string} event.newDate - 新日期
 * @param {string} event.newTime - 新时间
 */
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { bookingId, newDate, newTime } = event;

  if (!bookingId || !newDate || !newTime) {
    return { success: false, msg: '参数不完整' };
  }

  try {
    // 1. 查询预约信息
    const bookingRes = await db.collection('bookings').doc(bookingId).get();
    const booking = bookingRes.data;

    if (!booking) {
      return { success: false, msg: '预约不存在' };
    }

    // 2. 验证权限（只能修改自己的预约）
    if (booking._openid !== openid) {
      return { success: false, msg: '无权限修改' };
    }

    // 3. 验证状态（只能修改已确认的预约）
    if (booking.status !== 'confirmed') {
      return { success: false, msg: '该预约无法修改' };
    }

    // 4. 验证时间（不能改到过去的时间）
    if (!(bookingStartMs(newDate, newTime) > Date.now())) {
      return { success: false, msg: '不能改到过去的时间' };
    }

    // 活动 / 课程场次固定，改期会变成一张不存在的场次票，名额也对不上
    if (booking.activityId) {
      return { success: false, msg: '活动场次固定，如需改期请取消后重新报名' };
    }

    // 5. 新时段的闭馆与名额校验
    const problem = await slotProblem(booking, bookingId, newDate, newTime);
    if (problem) return { success: false, msg: problem };

    // 6. 更新预约（条件更新：已取消 / 已核销的不再改）
    const upd = await db.collection('bookings').where({ _id: bookingId, status: 'confirmed' }).update({
      data: {
        date: newDate,
        time: newTime,
        updateTime: db.serverDate(),
        // 记录改期历史
        changeHistory: db.command.push({
          oldDate: booking.date,
          oldTime: booking.time,
          newDate: newDate,
          newTime: newTime,
          changeTime: db.serverDate()
        })
      }
    });

    if (!upd || !upd.stats || upd.stats.updated !== 1) {
      return { success: false, msg: '该预约无法修改' };
    }

    // 7. 发送改期提醒（云端互调用 cloud.callFunction；云函数里没有 wx 全局）。按 bookingId 读库里已改好的日期时间；失败只记日志
    try {
      const r = await cloud.callFunction({
        name: 'sendBookingReminder',
        data: { type: 'changed', bookingId }
      });
      if (!r || !r.result || r.result.success !== true) {
        console.error('发送改期提醒失败:', bookingId, r && r.result);
      }
    } catch (err) {
      console.error('发送改期提醒失败:', bookingId, err);
    }

    return {
      success: true,
      msg: '改期成功'
    };
  } catch (err) {
    console.error('更新预约失败:', err);
    return { success: false, msg: '改期失败', error: err.message };
  }
};








