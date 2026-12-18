const connection = require('../config/db');

function createPet(ownerId, name, species, breed, age, image, favoriteTreat, callback) {
  const sql = 'INSERT INTO pets (owner_id, name, species, breed, age, image, favorite_treat) VALUES (?, ?, ?, ?, ?, ?, ?)';
  connection.query(sql, [ownerId, name, species, breed, age, image, favoriteTreat], callback);
}

function getPetsByOwner(ownerId, callback) {
  const sql = 'SELECT * FROM pets WHERE owner_id = ?';
  connection.query(sql, [ownerId], callback);
}

function getPetByIdAndOwner(petId, ownerId, callback) {
  const sql = 'SELECT * FROM pets WHERE id = ? AND owner_id = ?';
  connection.query(sql, [petId, ownerId], callback);
}

function updatePet(petId, ownerId, name, age, favoriteTreat, image, callback) {
  const sql = 'UPDATE pets SET name = ?, age = ?, favorite_treat = ?, image = COALESCE(?, image) WHERE id = ? AND owner_id = ?';
  connection.query(sql, [name, age, favoriteTreat, image, petId, ownerId], callback);
}

function deletePet(petId, ownerId, callback) {
  if (typeof ownerId === 'function') {
    callback = ownerId;
    ownerId = null;
  }

  const sql = ownerId
    ? 'DELETE FROM pets WHERE id = ? AND owner_id = ?'
    : 'DELETE FROM pets WHERE id = ?';
  const params = ownerId ? [petId, ownerId] : [petId];
  connection.query(sql, params, callback);
}

module.exports = {
  createPet,
  getPetsByOwner,
  getPetByIdAndOwner,
  updatePet,
  deletePet
};
