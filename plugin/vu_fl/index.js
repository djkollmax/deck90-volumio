'use strict';
// VU FL: un vumetro + un espectro dibujados abajo de la pantalla Now Playing.
// Al activarlo: apaga PeppyMeter/PeppySpectrum (usan la misma senal) y arranca vu-fl.service.
var libQ = require('/volumio/node_modules/kew');
var exec = require('child_process').exec;
var vconf = require('/volumio/node_modules/v-conf');

var VUS = [
  { value: 'azul', label: 'VU azul (L y R)' },
  { value: 'noche', label: 'VU noche - azul petroleo oscuro (L y R)' },
  { value: 'crema', label: 'VU crema clasico con lectura digital (L y R)' },
  { value: 'deck90', label: 'Deck 90 analogico (crema)' },
  { value: 'led', label: 'Deck 90 LED (barras L/R)' },
  { value: 'deckfull', label: 'Deck 90 casetera completa (ocupa toda la franja)' },
  { value: 'deckreel', label: 'Deck 90 REEL plateado (ocupa toda la franja)' },
  { value: 'deckclear', label: 'Deck 90 CLEAR - cassette transparente (ocupa toda la franja)' }
];
var ESPECTROS = [
  { value: 'fl', label: 'FL Spectrum (verde / amarillo, pico naranja)' },
  { value: 'showroom', label: 'FL Showroom (cian / celeste / rosa)' },
  { value: 'analizador', label: 'Analizador 55 bandas (blanco / celeste, grilla dB)' }
];

var SENS = [
  { value: 'suave', label: 'Suave' },
  { value: 'normal', label: 'Normal' },
  { value: 'intensa', label: 'Intensa (recomendada)' },
  { value: 'maxima', label: 'Maxima' }
];
var VEL = [
  { value: 'lenta', label: 'Lenta (aguja pesada)' },
  { value: 'normal', label: 'Normal (recomendada)' },
  { value: 'rapida', label: 'Rapida' }
];

module.exports = VuFl;
function VuFl(context) {
  this.context = context;
  this.commandRouter = context.coreCommand;
  this.logger = context.logger;
  this.config = new vconf();
}

VuFl.prototype.onVolumioStart = function () {
  var f = this.commandRouter.pluginManager.getConfigurationFile(this.context, 'config.json');
  this.config.loadFile(f);
  if (!this.config.get('vu')) this.config.set('vu', 'azul');
  if (!this.config.get('espectro')) this.config.set('espectro', 'fl');
  if (!this.config.get('sens')) this.config.set('sens', 'intensa');
  if (!this.config.get('vel')) this.config.set('vel', 'normal');
  return libQ.resolve();
};

VuFl.prototype.onStart = function () {
  this.logger.info('VU FL: activado');
  var self = this;
  exec('/usr/bin/sudo /sbin/modprobe snd_aloop index=7 pcm_substreams=2', function () {
    self.commandRouter.executeOnPlugin('audio_interface', 'alsa_controller', 'updateALSAConfigFile');
    exec('/usr/bin/sudo /usr/local/lib/volumio-ctl/mpd-reenganche.sh');
  });
  exec('/usr/bin/node /home/volumio/visual-toggle.js nowplaying', function () {
    exec('/usr/bin/sudo /bin/systemctl start vu-fl.service');
  });
  return libQ.resolve();
};

VuFl.prototype.onStop = function () {
  this.logger.info('VU FL: desactivado');
  var self2 = this;
  setTimeout(function () { self2.commandRouter.executeOnPlugin('audio_interface', 'alsa_controller', 'updateALSAConfigFile'); }, 1500);
  exec('/usr/bin/sudo /bin/systemctl stop vu-fl.service');
  return libQ.resolve();
};

function opcion(lista, v) {
  for (var i = 0; i < lista.length; i++) if (lista[i].value === v) return lista[i];
  return lista[0];
}

VuFl.prototype.getUIConfig = function () {
  var vu = this.config.get('vu') || 'azul', es = this.config.get('espectro') || 'fl';
  var se = this.config.get('sens') || 'intensa', ve = this.config.get('vel') || 'normal';
  return libQ.resolve({
    page: { label: 'VU FL - vumetro y espectro en Now Playing' },
    sections: [{
      id: 'modelos', element: 'section', label: 'Modelos',
      description: 'Se muestran abajo de la pantalla de reproduccion. El cambio se ve al instante.',
      onSave: { type: 'controller', endpoint: 'user_interface/vu_fl', method: 'guardar' },
      saveButton: { label: 'Guardar', data: ['vu', 'espectro', 'sens', 'vel'] },
      content: [
        { id: 'vu', element: 'select', label: 'Vumetro', value: opcion(VUS, vu), options: VUS },
        { id: 'espectro', element: 'select', label: 'Espectro', value: opcion(ESPECTROS, es), options: ESPECTROS },
        { id: 'sens', element: 'select', label: 'Sensibilidad del espectro', value: opcion(SENS, se), options: SENS },
        { id: 'vel', element: 'select', label: 'Velocidad del vumetro', value: opcion(VEL, ve), options: VEL }
      ]
    }]
  });
};

VuFl.prototype.guardar = function (data) {
  var vu = data.vu && data.vu.value ? data.vu.value : 'azul';
  var es = data.espectro && data.espectro.value ? data.espectro.value : 'fl';
  this.config.set('vu', vu);
  this.config.set('espectro', es);
  this.config.set('sens', data.sens && data.sens.value ? data.sens.value : 'intensa');
  this.config.set('vel', data.vel && data.vel.value ? data.vel.value : 'normal');
  this.config.save();
  this.commandRouter.pushToastMessage('success', 'VU FL', 'Modelos guardados');
  return libQ.resolve();
};

VuFl.prototype.onRestart = function () {};
VuFl.prototype.getConfigurationFiles = function () { return ['config.json']; };
VuFl.prototype.setUIConfig = function () {};
VuFl.prototype.getConf = function () {};
VuFl.prototype.setConf = function () {};
