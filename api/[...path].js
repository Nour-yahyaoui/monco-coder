// Point d'entrée serverless Vercel (@vercel/node).
// Toute la logique vit dans server.js ; ce fichier ne fait que l'exposer
// au routeur de fonctions de Vercel.
const handler = require('../server.js');

module.exports = handler;
module.exports.handler = handler;
