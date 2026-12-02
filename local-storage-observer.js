(() => {
	const toggleEvent = 'save-private-window-data-toggle-local-storage-observer';
	const changeEvent = 'save-private-window-data-local-storage-changed';
	let storage;
	let storagePrototype;
	let wrappers = new Map();

	function enableObserver() {
		if (!location.origin || location.origin == 'null') {
			return;
		}

		try {
			storage = window.localStorage;
		} catch (error) {
			if (error.name == 'SecurityError') {
				return;
			}

			throw error;
		}

		storagePrototype = Object.getPrototypeOf(storage);

		for (let method of [ 'setItem', 'removeItem', 'clear' ]) {
			if (wrappers.has(method)) {
				continue;
			}

			let descriptor = Object.getOwnPropertyDescriptor(storagePrototype, method);
			let original = descriptor && descriptor['value'];

			if (typeof original != 'function') {
				continue;
			}

			let wrapper = function(...args) {
				let result = Reflect.apply(original, this, args);

				if (this === storage) {
					window.dispatchEvent(new Event(changeEvent));
				}

				return result;
			};

			Object.defineProperty(storagePrototype, method, {
				...descriptor,
				'value': wrapper
			});
			wrappers.set(method, { 'descriptor': descriptor, 'wrapper': wrapper });
		}

	}

	function disableObserver() {
		for (let [method, entry] of wrappers) {
			if (storagePrototype[method] === entry['wrapper']) {
				Object.defineProperty(storagePrototype, method, entry['descriptor']);
			}
		}

		wrappers.clear();
	}

	window.addEventListener(toggleEvent, (event) => {
		if (event.detail === true) {
			enableObserver();
		} else if (event.detail === false) {
			disableObserver();
		}
	});
})();
