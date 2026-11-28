import { parseBindingDataHeader } from "./binding-data.mjs";
import { renderBindings } from "./render-bindings.mjs";

// The user clicked our button, get the active tab in the current window using
// the tabs API.
let tabs = await messenger.tabs.query({ active: true, currentWindow: true });

// Get the message currently displayed in the active tab, using the
// messageDisplay API. Note: This needs the messagesRead permission.
// The returned message is a MessageHeader object with the most relevant
// information.
let message = await messenger.messageDisplay.getDisplayedMessage(tabs[0].id);

// Request the full message to access its full set of headers.
let fullMessage = await messenger.messages.getFull(message.id);

let bindingData = fullMessage.headers['binding-data'][0];

const result = await parseBindingDataHeader(bindingData);

renderBindings(result, document.getElementById('binding-container'));

/*
let bindingType = result.bindingType;
let bindingDataObject = result.bindings;

document.getElementById("binding-type").textContent = bindingType;
document.getElementById("binding-data-object").textContent = bindingDataObject;
*/
