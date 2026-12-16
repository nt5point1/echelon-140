/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {actionCreators as ac, actionTypes as at, actionUtils as au} from "chrome://userchrome/content/pages/activity-stream/common/Actions.sys.mjs";

const DEFAULT_OPTIONS = {
  dispatch(action) {
    throw new Error(`\nMessageChannel: Received action ${action.type}, but no dispatcher was defined.\n`);
  },
  outgoingMessageName: "ActivityStream:MainToContent",
  incomingMessageName: "ActivityStream:ContentToMain"
};

class ActivityStreamMessageChannel {

  constructor(options = {}) {
    Object.assign(this, DEFAULT_OPTIONS, options);
    this.middleware = this.middleware.bind(this);
    this.nextPortID = 0;
  }

  // Ports live for one document, not one tab. Snapshot the message before
  // posting it, just as RemotePageManager did across the process boundary.
  connect(win) {
    const portID = `${Services.appinfo.processID}:${this.nextPortID++}`;
    const listeners = new Map();
    const target = {
      portID,
      url: win.document.documentURI.split(/[?#]/)[0],
      get browser() { return win.browsingContext.embedderElement; },
      sendAsyncMessage: (name, action) => {
        const message = win.structuredClone({name, data: action});
        Services.tm.dispatchToMainThread(() => {
          if (this.channel?.has(portID)) {
            for (const listener of listeners.get(name) || []) {
              listener(message);
            }
          }
        });
      }
    };
    this.channel.set(portID, target);
    win.addMessageListener = (name, listener) => {
      if (!listeners.has(name)) {
        listeners.set(name, new Set());
      }
      listeners.get(name).add(listener);
    };
    win.removeMessageListener = (name, listener) => listeners.get(name)?.delete(listener);
    win.sendAsyncMessage = (name, action) => {
      if (name === this.incomingMessageName) {
        const data = structuredClone(action);
        Services.tm.dispatchToMainThread(() => {
          if (this.channel?.has(portID)) {
            this.onMessage({target, data});
          }
        });
      }
    };
    win.addEventListener("load", () => this.onNewTabLoad({target}), {once: true});
    win.addEventListener("unload", () => {
      if (this.channel?.delete(portID)) {
        this.onNewTabUnload({target});
      }
    }, {once: true});
    this.onNewTabInit({target});
  }

  middleware(store) {
    return next => action => {
      const skipMain = action.meta && action.meta.skipMain;
      if (!this.channel && !skipMain) {
        next(action);
        return;
      }
      if (au.isSendToContent(action)) {
        this.send(action);
      } else if (au.isBroadcastToContent(action)) {
        this.broadcast(action);
      }

      if (!skipMain) {
        next(action);
      }
    };
  }

  /**
   * onActionFromContent - Handler for actions from a content processes
   *
   * @param  {object} action  A Redux action
   * @param  {string} targetId The portID of the port that sent the message
   */
  onActionFromContent(action, targetId) {
    this.dispatch(ac.SendToMain(action, targetId));
  }

  /**
   * broadcast - Sends an action to all ports
   *
   * @param  {object} action A Redux action
   */
  broadcast(action) {
    for (const target of this.channel.values()) {
      target.sendAsyncMessage(this.outgoingMessageName, action);
    }
  }

  send(action) {
    this.channel.get(action.meta.toTarget)?.sendAsyncMessage(this.outgoingMessageName, action);
  }

  createChannel() {
    this.channel = new Map();
  }

  destroyChannel() {
    this.channel = null;
  }

  onNewTabInit(msg) {
    this.onActionFromContent({
      type: at.NEW_TAB_INIT,
      data: msg.target
    }, msg.target.portID);
  }

  /**
   * onNewTabLoad - Handler for special RemotePage:Load message fired by RemotePages
   *
   * @param  {obj} msg The messsage from a page that was just loaded
   */
  onNewTabLoad(msg) {
    this.onActionFromContent({type: at.NEW_TAB_LOAD}, msg.target.portID);
  }

  /**
   * onNewTabUnloadLoad - Handler for special RemotePage:Unload message fired by RemotePages
   *
   * @param  {obj} msg The messsage from a page that was just unloaded
   */
  onNewTabUnload(msg) {
    this.onActionFromContent({type: at.NEW_TAB_UNLOAD}, msg.target.portID);
  }

  /**
   * onMessage - Handles custom messages from content. It expects all messages to
   *             be formatted as Redux actions, and dispatches them to this.store
   *
   * @param  {obj} msg A custom message from content
   * @param  {obj} msg.action A Redux action (e.g. {type: "HELLO_WORLD"})
   * @param  {obj} msg.target A message target
   */
  onMessage(msg) {
    const {portID} = msg.target;
    if (!msg.data || !msg.data.type) {
      console.error(new Error(`Received an improperly formatted message from ${portID}`));
      return;
    }
    let action = {};
    Object.assign(action, msg.data);
    // target is used to access a browser reference that came from the content
    // and should only be used in feeds (not reducers)
    action._target = msg.target;
    this.onActionFromContent(action, portID);
  }
};

export {ActivityStreamMessageChannel, DEFAULT_OPTIONS};
