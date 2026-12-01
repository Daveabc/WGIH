'use strict';

const db = require('../db');

const byName = db.prepare('SELECT * FROM roles WHERE name = ?');
const byId = db.prepare('SELECT * FROM roles WHERE id = ?');
const all = db.prepare('SELECT * FROM roles ORDER BY id');

module.exports = {
  getByName: (name) => byName.get(name),
  getById: (id) => byId.get(id),
  list: () => all.all(),
};
