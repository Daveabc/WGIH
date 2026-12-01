'use strict';

const db = require('../db');

const insert = db.prepare(
  `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, detail, ip)
   VALUES (@actor_user_id, @action, @target_type, @target_id, @detail, @ip)`
);

const recent = db.prepare(
  'SELECT * FROM audit_logs ORDER BY id DESC LIMIT @limit OFFSET @offset'
);

/**
 * Record a privileged/administrative action. `detail` may be any JSON-able value.
 */
function log({ actorUserId = null, action, targetType = null, targetId = null, detail = null, ip = null }) {
  insert.run({
    actor_user_id: actorUserId,
    action,
    target_type: targetType,
    target_id: targetId != null ? String(targetId) : null,
    detail: detail != null ? JSON.stringify(detail) : null,
    ip,
  });
}

module.exports = {
  log,
  recent: (limit = 100, offset = 0) => recent.all({ limit, offset }),
};
