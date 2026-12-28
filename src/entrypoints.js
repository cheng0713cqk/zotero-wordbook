function install() {}
function uninstall() {}
async function startup() { await Wordbook.start(); }
function onMainWindowLoad({window}) { Wordbook.attach(window); }
function onMainWindowUnload({window}) { Wordbook.detach(window); }
async function shutdown() { await Wordbook.stop(); }