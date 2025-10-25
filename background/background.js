async function onMessageDisplayed(tab, message) {
    const fullMessage = await messenger.messages.getFull(message.id);
    const messageButton = messenger.messageDisplayAction;

    if ('binding-data' in fullMessage.headers)  {    
        messageButton.enable(tab.id);
        messageButton.setTitle({ tabId: tab.id, title: 'DCS Binding Data' });
    } else {
        messageButton.disable(tab.id);
        messageButton.setTitle({ tabId: tab.id, title: 'No Binding Data' });
    }
}

const init = async () => {
    messenger.messageDisplay.onMessageDisplayed.addListener(onMessageDisplayed);
};

init();