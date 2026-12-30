import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { debounce, scheduleOnce } from '@ember/runloop';

import { TrackedSet } from 'tracked-built-ins';

const ACTIVATE_NONE = 0;
const ACTIVATE_FIRST = 1;
const ACTIVATE_LAST = 2;

const PREVENTED_KEYDOWN_EVENTS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
]);

export default class ListboxComponent extends Component {
  @tracked activeOptionIndex;
  activateBehaviour = ACTIVATE_NONE;
  buttonElement;
  guid = `${guidFor(this)}-headlessui-listbox`;
  @tracked _isOpen = this.args.isOpen || false;
  labelElement;
  optionsElement;
  optionElements = [];
  optionComponents = [];
  search = '';
  @tracked selectedOptionIndexes = new TrackedSet();

  get activeOptionGuid() {
    return this.optionElements[this.activeOptionIndex]?.id;
  }

  get isDisabled() {
    return !!this.args.disabled;
  }

  get selectedOptionGuids() {
    return Array.from(this.selectedOptionIndexes).map(
      (i) => this.optionElements[i]?.id
    );
  }

  get isOpen() {
    return this._isOpen;
  }

  set isOpen(isOpen) {
    if (isOpen) {
      this.activeOptionIndex = undefined;
      this.selectedOptionIndexes.clear();
      this.optionElements = [];
      this._isOpen = true;
    } else {
      this._isOpen = false;
    }
  }

  @action
  closeListbox() {
    this.isOpen = false;
  }

  @action
  handleButtonClick(e) {
    if (e.button !== 0) return;
    this.activateBehaviour = ACTIVATE_NONE;
    this.isOpen = !this.isOpen;
  }

  @action
  handleClickOutside(e) {
    let isClickOutsideButton = !e.srcElement.closest(
      `#${this.buttonElement.id}`
    );
    if (isClickOutsideButton) {
      this.closeListbox();
    }
    return true;
  }

  @action
  handleKeyDown(event) {
    if (PREVENTED_KEYDOWN_EVENTS.has(event.key)) {
      event.preventDefault();
    }
  }

  @action
  handleKeyUp(event) {
    let previousActiveOptionIndex = this.activeOptionIndex;

    if (event.key === 'ArrowDown') {
      if (!this.isOpen) {
        this.activateBehaviour = ACTIVATE_FIRST;
        this.isOpen = true;
      } else {
        this.setNextOptionActive();
      }
    } else if (event.key === 'ArrowRight') {
      if (this.isOpen) {
        this.setNextOptionActive();
      }
    } else if (event.key === 'ArrowUp') {
      if (!this.isOpen) {
        this.activateBehaviour = ACTIVATE_LAST;
        this.isOpen = true;
      } else {
        this.setPreviousOptionActive();
      }
    } else if (event.key === 'ArrowLeft') {
      if (this.isOpen) {
        this.setPreviousOptionActive();
      }
    } else if (event.key === 'Home' || event.key === 'PageUp') {
      this.setFirstOptionActive();
    } else if (event.key === 'End' || event.key === 'PageDown') {
      this.setLastOptionActive();
    } else if (event.key === 'Escape') {
      this.isOpen = false;
    }

    if (PREVENTED_KEYDOWN_EVENTS.has(event.key)) {
      this.scrollActiveOptionIntoView(previousActiveOptionIndex);
    }
  }

  @action
  handleKeyPress(event) {
    if (
      event.key === 'Enter' ||
      ((event.key === 'Space' || event.key === ' ') && this.search === '')
    ) {
      this.activateBehaviour = ACTIVATE_FIRST;
      if (this.isOpen) {
        this.setSelectedOption(event.target, event);
        if (!this.args.multiple) {
          this.isOpen = false;
        }
      } else {
        this.isOpen = true;
      }
      event.preventDefault();
      event.stopPropagation();
    } else if (event.key.length === 1) {
      this.addSearchCharacter(event.key);
    }
  }
  @action
  handleLabelClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.ctrlKey || e.button !== 0) return;
    this.buttonElement.focus();
  }

  @action
  openListbox() {
    this.isOpen = true;
  }

  @action
  registerButtonElement(buttonElement) {
    this.buttonElement = buttonElement;
  }

  @action
  unregisterButtonElement() {
    this.buttonElement = undefined;
  }

  @action
  registerLabelElement(labelElement) {
    this.labelElement = labelElement;
  }

  @action
  registerOptionElement(optionComponent, optionElement) {
    this.optionElements.push(optionElement);

    // store the index at which the option appears in the list
    // so we can avoid a O(n) find operation later
    let index = this.optionElements.length - 1;
    optionComponent.index = index;
    optionElement.setAttribute('data-index', index);

    this.optionComponents[index] = optionComponent;

    // Need to schedule this to run after render. If not, you get an error that
    // says:
    //
    // Attempted to rerender, but the Ember application has had an unrecoverable
    // error occur during render. You should reload the application after fixing
    // the cause of the error.
    scheduleOnce('afterRender', this, this.setDefaultActiveOption);
  }

  @action
  unregisterOptionElement(optionComponent, optionElement) {
    let removedIndex = this.optionElements.findIndex((element) => {
      return element === optionElement;
    });

    if (removedIndex === -1) {
      return;
    }

    this.optionElements = this.optionElements.filter((element) => {
      return element !== optionElement;
    });

    this.optionComponents = this.optionComponents.filter((component) => {
      return component !== optionComponent;
    });

    this.optionComponents.forEach((component, index) => {
      let element = this.optionElements[index];

      component.index = index;
      element.setAttribute('data-index', index);
    });

    if (this.activeOptionIndex === removedIndex) {
      this.activeOptionIndex = undefined;
    } else if (this.activeOptionIndex > removedIndex) {
      this.activeOptionIndex--;
    }

    let selectedIndexes = this.optionComponents
      .filter((option) => option.isSelected)
      .map((option) => option.index);

    this.selectedOptionIndexes = new TrackedSet(selectedIndexes);
  }

  setDefaultActiveOption() {
    let selectedIndexes = this.optionComponents
      .filter((o) => o.isSelected)
      .map((o) => o.index);

    this.selectedOptionIndexes = new TrackedSet(selectedIndexes);

    if (this.selectedOptionIndexes.size === 0) {
      let previousActiveOptionIndex = this.activeOptionIndex;
      switch (this.activateBehaviour) {
        case ACTIVATE_FIRST:
          this.setFirstOptionActive();
          break;
        case ACTIVATE_LAST:
          this.setLastOptionActive();
          break;
      }

      // Opening with the Up or Down key activates an option after rendering.
      this.scrollActiveOptionIntoView(previousActiveOptionIndex);
    } else {
      this.activeOptionIndex = Math.min(...this.selectedOptionIndexes);
    }
  }

  @action
  registerOptionsElement(optionsElement) {
    this.optionsElement = optionsElement;
  }

  @action
  unregisterOptionsElement() {
    this.optionsElement = undefined;
  }

  @action
  setActiveOption(optionComponent) {
    this.optionElements.forEach((o, i) => {
      if (o.id === optionComponent.guid && !o.hasAttribute('disabled')) {
        this.activeOptionIndex = i;
        document.querySelector('#' + optionComponent.guid).focus();
      }
    });
  }

  @action
  setSelectedOption(optionComponent, e) {
    let optionIndex, optionValue;

    if (optionComponent.constructor.name === 'ListboxOptionComponent') {
      optionValue = optionComponent.args.value;
      optionIndex = optionComponent.index;
    } else if (this.activeOptionIndex !== undefined) {
      optionValue = this.optionComponents[this.activeOptionIndex].args.value;
      optionIndex = parseInt(
        this.optionElements[this.activeOptionIndex].getAttribute('data-index')
      );
    } else {
      return;
    }

    if (!this.optionElements[optionIndex].hasAttribute('disabled')) {
      if (this.args.multiple) {
        let value = this.args.value ?? [];

        if (this.selectedOptionIndexes.has(optionIndex)) {
          optionValue = value.filter((i) => i !== optionValue);
          this.selectedOptionIndexes.delete(optionIndex);
        } else {
          optionValue = [...value, optionValue];
          this.selectedOptionIndexes.add(optionIndex);
        }
      } else {
        this.selectedOptionIndexes.add(optionIndex);
      }

      if (this.args.onChange) {
        this.args.onChange(optionValue);
      }

      if (e.type === 'click' && !this.args.multiple) {
        this.isOpen = false;
      }
    } else {
      this.optionsElement.focus();
    }
  }

  scrollActiveOptionIntoView(previousActiveOptionIndex) {
    let optionElement = this.optionElements[this.activeOptionIndex];
    if (
      this.isOpen &&
      previousActiveOptionIndex !== this.activeOptionIndex &&
      optionElement
    ) {
      this.scrollIntoView(optionElement, true);
    }
  }

  scrollIntoView(optionElement, nearest = false) {
    // The option may have been removed from the DOM by a re-render while
    // still registered with the listbox (e.g. search/type-ahead racing a
    // re-render) — without a parent there is nothing to scroll.
    if (!optionElement.parentElement) {
      return;
    }

    // Cannot use optionElement.scrollIntoView() here because that function
    // also scrolls the *window* by some amount. Here, we don't want to
    // jerk the window, we just want to make the the option element visible
    // inside its container.

    let container = optionElement.parentElement;

    if (nearest) {
      let containerRect = container.getBoundingClientRect();
      let optionRect = optionElement.getBoundingClientRect();
      let scale = containerRect.height / container.offsetHeight;
      if (!scale) {
        return;
      }

      let top = containerRect.top + container.clientTop * scale;
      let bottom = top + container.clientHeight * scale;

      // Keyboard navigation should only scroll when the new option is outside
      // the visible area. Convert visual distances to scroll coordinates.
      if (optionRect.top < top) {
        container.scrollTop += (optionRect.top - top) / scale;
      } else if (optionRect.bottom > bottom) {
        container.scrollTop += (optionRect.bottom - bottom) / scale;
      }
      return;
    }

    container.scroll(0, optionElement.offsetTop - container.offsetTop);
  }

  @action
  unsetActiveOption() {
    this.activeOptionIndex = undefined;
  }

  setNextOptionActive() {
    let nextActiveOptionIndex =
      this.activeOptionIndex !== undefined ? this.activeOptionIndex + 1 : 0;

    for (let i = nextActiveOptionIndex; i < this.optionElements.length; i++) {
      if (!this.optionElements[i].hasAttribute('disabled')) {
        this.activeOptionIndex = i;
        break;
      }
    }
  }

  setPreviousOptionActive() {
    let previousActiveOptionIndex =
      this.activeOptionIndex !== undefined
        ? this.activeOptionIndex - 1
        : this.optionElements.length - 1;

    for (let i = previousActiveOptionIndex; i >= 0; i--) {
      if (!this.optionElements[i].hasAttribute('disabled')) {
        this.activeOptionIndex = i;
        break;
      }
    }
  }

  setFirstOptionActive() {
    for (let i = 0; i < this.optionElements.length; i++) {
      if (!this.optionElements[i].hasAttribute('disabled')) {
        this.activeOptionIndex = i;
        break;
      }
    }
  }

  setLastOptionActive() {
    for (let i = this.optionElements.length - 1; i >= 0; i--) {
      if (!this.optionElements[i].hasAttribute('disabled')) {
        this.activeOptionIndex = i;
        break;
      }
    }
  }

  clearSearch() {
    this.search = '';
  }

  addSearchCharacter(key) {
    debounce(this, this.clearSearch, 500);

    this.search += key.toLowerCase();

    for (let i = 0; i < this.optionElements.length; i++) {
      let optionElement = this.optionElements[i];

      if (
        optionElement.isConnected &&
        !optionElement.hasAttribute('disabled') &&
        optionElement.textContent.trim().toLowerCase().startsWith(this.search)
      ) {
        this.scrollIntoView(optionElement);

        this.activeOptionIndex = i;
        break;
      }
    }
  }
}
