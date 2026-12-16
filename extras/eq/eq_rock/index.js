'use strict';
// EQ Rock: mete un ecualizador de 10 bandas (ALSA "equal" + LADSPA CAPS Eq10) en la cadena de Volumio.
// La curva se guarda en /data/INTERNAL/eq_rock/alsaequal.bin y se ajusta con /home/volumio/eq_rock/eq.sh
var libQ = require('/volumio/node_modules/kew');

module.exports = EqRock;
function EqRock(context) {
  this.context = context;
  this.commandRouter = context.coreCommand;
  this.logger = context.logger;
}

EqRock.prototype.onVolumioStart = function () { return libQ.resolve(); };

EqRock.prototype.actualizarAlsa = function () {
  var self = this;
  setTimeout(function () {
    self.commandRouter.executeOnPlugin('audio_interface', 'alsa_controller', 'updateALSAConfigFile');
  }, 1500);
};

EqRock.prototype.onStart = function () {
  this.logger.info('EQ Rock: activado');
  this.actualizarAlsa();
  return libQ.resolve();
};

EqRock.prototype.onStop = function () {
  this.logger.info('EQ Rock: desactivado');
  this.actualizarAlsa();
  return libQ.resolve();
};

EqRock.prototype.onRestart = function () {};
EqRock.prototype.getConfigurationFiles = function () { return ['config.json']; };
EqRock.prototype.getUIConfig = function () {
  return libQ.resolve({
    page: { label: 'EQ Rock' },
    sections: [{ id: 'info', element: 'section', label: 'Ecualizador rock activo (curva fija). Para apagarlo, desactivá este complemento.', content: [] }]
  });
};
EqRock.prototype.setUIConfig = function () {};
EqRock.prototype.getConf = function () {};
EqRock.prototype.setConf = function () {};
