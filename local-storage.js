(() => {
	if (!chrome.extension.inIncognitoContext || !location.origin || location.origin == 'null') {
		return;
	}

	const origin = location.origin;
	const toggleObserverEvent = 'save-private-window-data-toggle-local-storage-observer';
	const autoSaveInterval = 10_000;
	const autoSaveDebounce = 2_000;
	let autoSave = false;
	let autoSaveSettingChanged = false;
	let valuesReady = false;
	let lastSavedValues;
	let saveInProgress = false;
	let savePending = false;
	let saveInterval;
	let saveTimeout;

	function getValues() {
		let values = Object.create(null);

		for (let index = 0; index < localStorage.length; index++) {
			let key = localStorage.key(index);
			values[key] = localStorage.getItem(key);
		}

		return values;
	}

	function valuesEqual(values, savedValues) {
		let keys = Object.keys(values);
		let savedKeys = Object.keys(savedValues);

		if (keys.length != savedKeys.length) {
			return false;
		}

		for (let key of keys) {
			if (!Object.prototype.hasOwnProperty.call(savedValues, key) || values[key] !== savedValues[key]) {
				return false;
			}
		}

		return true;
	}

	function restoreValues() {
		return chrome.runtime.sendMessage({
			'action': 'load-local-storage',
			'origin': origin
		}).then((res) => {
			let values = res && res['values'];

			if (values) {
				for (let [key, value] of Object.entries(values)) {
					localStorage.setItem(key, value);
				}
			}

			return values;
		});
	}

	chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
		if (message['action'] == 'get-local-storage') {
			sendResponse({ 'origin': origin, 'values': getValues() });
		} else if (message['action'] == 'clear-local-storage') {
			localStorage.clear();
			sendResponse();
		} else if (message['action'] == 'restore-local-storage') {
			restoreValues();
			sendResponse();
		}
	});

	chrome.storage.onChanged.addListener((changes) => {
		if (changes['auto_save']) {
			autoSaveSettingChanged = true;
			setAutoSave(changes['auto_save']['newValue']);
		}
	});
	chrome.storage.local.get('auto_save').then((res) => {
		if (!autoSaveSettingChanged) {
			setAutoSave(res['auto_save']);
		}
	});

	function setAutoSave(enabled) {
		autoSave = Boolean(enabled);
		window.dispatchEvent(new CustomEvent(toggleObserverEvent, { 'detail': autoSave }));

		if (!autoSave) {
			clearInterval(saveInterval);
			clearTimeout(saveTimeout);
			saveInterval = undefined;
			saveTimeout = undefined;
			lastSavedValues = undefined;
			savePending = false;
		}

		if (!valuesReady) {
			return;
		}

		if (autoSave) {
			if (saveInterval === undefined) {
				saveInterval = setInterval(saveLocalStorage, autoSaveInterval);
			}
			scheduleSaveLocalStorage();
		}
	}

	function scheduleSaveLocalStorage() {
		if (!autoSave || !valuesReady) {
			return;
		}

		clearTimeout(saveTimeout);
		saveTimeout = setTimeout(() => {
			saveTimeout = undefined;
			saveLocalStorage();
		}, autoSaveDebounce);
	}

	function saveLocalStorage() {
		if (!autoSave || !valuesReady) {
			return;
		}
		if (saveInProgress) {
			savePending = true;
			return;
		}

		let values = getValues();
		if (lastSavedValues && valuesEqual(values, lastSavedValues)) {
			return;
		}
		if (lastSavedValues === undefined && Object.keys(values).length === 0) {
			lastSavedValues = values;
			return;
		}

		saveInProgress = true;
		chrome.runtime.sendMessage({
			'action': 'store-local-storage',
			'origin': origin,
			'values': values
		}).then(() => {
			if (autoSave) {
				lastSavedValues = values;
			}
		}).catch((error) => {
			console.error('Failed to save private local storage.', error);
		}).finally(() => {
			saveInProgress = false;
			if (savePending) {
				savePending = false;
				if (autoSave) {
					scheduleSaveLocalStorage();
				}
			}
		});
	}

	window.addEventListener('save-private-window-data-local-storage-changed', scheduleSaveLocalStorage);
	window.addEventListener('storage', scheduleSaveLocalStorage);
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState == 'hidden') {
			saveLocalStorage();
		}
	});
	addEventListener('pagehide', saveLocalStorage);

	restoreValues().then((savedValues) => {
		if (savedValues && autoSave) {
			lastSavedValues = savedValues;
		}
		valuesReady = true;
		setAutoSave(autoSave);
	});
})();