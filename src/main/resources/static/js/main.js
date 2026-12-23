'use strict';

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
        // Save data or send analytics (e.g., via navigator.sendBeacon)
    }
});

window.addEventListener('pagehide', (event) => {
    // Cleanup tasks
});

var usernamePage = document.querySelector('#username-page');
var chatPage = document.querySelector('#chat-page');
var usernameForm = document.querySelector('#usernameForm');
var messageForm = document.querySelector('#messageForm');
var messageInput = document.querySelector('#message');
var messageArea = document.querySelector('#messageArea');
var connectingElement = document.querySelector('.connecting');

var stompClient = null;
var username = null;

var colors = [
    '#2196F3', '#32c787', '#00BCD4', '#ff5652',
    '#ffc107', '#ff85af', '#FF9800', '#39bbb0'
];

function connect(event) {
    username = document.querySelector('#name').value.trim();

    if (username) {
        usernamePage.classList.add('hidden');
        chatPage.classList.remove('hidden');
        renderProducts();

        var socket = new SockJS('/ws');
        stompClient = Stomp.over(socket);

        stompClient.connect({}, onConnected, onError);
    }
    event.preventDefault();
}

function onConnected() {
    // subscribe to the public topic
    stompClient.subscribe('/topic/public', onMessageReceived);

    // tell your username to the server
    stompClient.send("/app/chat.addUser",
        {},
        JSON.stringify({sender: username, type: 'JOIN'})
    )

    connectingElement.classList.add('hidden');
}

function onError(error) {
    connectingElement.textContent = 'Could not connect to WebSocket server. Please refresh this page to try again!';
    connectingElement.style.color = 'red';
}

function sendMessage(event) {
    var messageContent = messageInput.value.trim();
    if (messageContent && stompClient) {
        var chatMessage = {
            sender: username,
            content: messageInput.value,
            type: 'CHAT'
        };
        stompClient.send("/app/chat.sendMessage", {}, JSON.stringify(chatMessage));
        messageInput.value = '';
    }
    event.preventDefault();
}


function onMessageReceived(payload) {
    var message = JSON.parse(payload.body);

    var messageElement = document.createElement('li');

    if (message.type === 'JOIN') {
        messageElement.classList.add('event-message');
        message.content = message.sender + ' joined!';
    } else if (message.type === 'LEAVE') {
        messageElement.classList.add('event-message');
        message.content = message.sender + ' left!';
    } else {
        messageElement.classList.add('chat-message');

        var avatarElement = document.createElement('i');
        var avatarText = document.createTextNode(message.sender[0]);
        avatarElement.appendChild(avatarText);
        avatarElement.style['background-color'] = getAvatarColor(message.sender);

        messageElement.appendChild(avatarElement);

        var usernameElement = document.createElement('span');
        var usernameText = document.createTextNode(message.sender);
        usernameElement.appendChild(usernameText);
        messageElement.appendChild(usernameElement);
    }

    var textElement = document.createElement('p');
    var messageText = document.createTextNode(message.content);
    textElement.appendChild(messageText);

    messageElement.appendChild(textElement);

    messageArea.appendChild(messageElement);
    messageArea.scrollTop = messageArea.scrollHeight;
}

function getAvatarColor(messageSender) {
    var hash = 0;
    for (var i = 0; i < messageSender.length; i++) {
        hash = 31 * hash + messageSender.charCodeAt(i);
    }
    var index = Math.abs(hash % colors.length);
    return colors[index];
}

usernameForm.addEventListener('submit', connect, true);
messageForm.addEventListener('submit', sendMessage, true);

const DEFAULT_PRODUCTS = [
    { id: 1, barcode: "7501000000011", name: "Product", stock: 2, price: 1.85, cost: 1.20, category: "Groceries" },
    { id: 2, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 3, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 4, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 5, barcode: "7501000000059", name: "Product", stock: 70, price: 0.65, cost: 0.35, category: "Groceries" },
    { id: 6, barcode: "7501000000066", name: "Product", stock: 40, price: 2.80, cost: 2.00, category: "Dairy" },
    { id: 7, barcode: "7501000000073", name: "Product", stock: 55, price: 1.95, cost: 1.35, category: "Dairy" },
    { id: 8, barcode: "7501000000080", name: "Product", stock: 28, price: 2.25, cost: 1.50, category: "Groceries" },
    { id: 9, barcode: "7501000000097", name: "Product", stock: 48, price: 1.35, cost: 0.85, category: "Groceries" },
    { id: 10, barcode: "7501000000103", name: "Product", stock: 65, price: 1.75, cost: 1.15, category: "Groceries" },
    { id: 11, barcode: "7501000000110", name: "Product", stock: 80, price: 0.85, cost: 0.50, category: "Groceries" },
    { id: 12, barcode: "7501000000127", name: "Product", stock: 32, price: 4.50, cost: 3.00, category: "Groceries" },
    { id: 13, barcode: "7501000000134", name: "Product", stock: 42, price: 2.90, cost: 1.90, category: "Cleaning" },
    { id: 14, barcode: "7501000000141", name: "Product", stock: 35, price: 5.25, cost: 3.50, category: "Cleaning" },
    { id: 15, barcode: "7501000000158", name: "Product", stock: 50, price: 3.80, cost: 2.50, category: "Cleaning" },
    { id: 16, barcode: "7501000000165", name: "Product", stock: 45, price: 1.60, cost: 1.00, category: "Cleaning" },
    { id: 17, barcode: "7501000000172", name: "Product", stock: 58, price: 1.40, cost: 0.90, category: "Snacks" },
    { id: 18, barcode: "7501000000189", name: "Product", stock: 40, price: 2.15, cost: 1.40, category: "Beverages" },
    { id: 19, barcode: "7501000000196", name: "Product", stock: 75, price: 0.95, cost: 0.50, category: "Beverages" },
    { id: 20, barcode: "7501000000202", name: "Product", stock: 30, price: 2.40, cost: 1.55, category: "Beverages" },
    { id: 21, barcode: "7501000000219", name: "Product", stock: 25, price: 2.75, cost: 1.80, category: "Fruits and Vegetables" },
    { id: 22, barcode: "7501000000226", name: "Product", stock: 40, price: 0.90, cost: 0.50, category: "Fruits and Vegetables" },
    { id: 23, barcode: "7501000000233", name: "Product", stock: 35, price: 1.85, cost: 1.10, category: "Fruits and Vegetables" },
    { id: 24, barcode: "7501000000240", name: "Product", stock: 48, price: 1.20, cost: 0.70, category: "Fruits and Vegetables" },
    { id: 25, barcode: "7501000000257", name: "Product", stock: 55, price: 1.10, cost: 0.65, category: "Fruits and Vegetables" },
    { id: 26, barcode: "7501000000264", name: "Product", stock: 22, price: 4.80, cost: 3.20, category: "Dairy" },
    { id: 27, barcode: "7501000000271", name: "Product", stock: 30, price: 2.60, cost: 1.75, category: "Dairy" },
    { id: 28, barcode: "7501000000288", name: "Product", stock: 38, price: 2.95, cost: 1.90, category: "Groceries" },
    { id: 29, barcode: "7501000000295", name: "Product", stock: 44, price: 1.70, cost: 1.05, category: "Groceries" },
    { id: 30, barcode: "7501000000301", name: "Product", stock: 26, price: 3.90, cost: 2.50, category: "Groceries" },
    { id: 31, barcode: "7501000000011", name: "Product", stock: 2, price: 1.85, cost: 1.20, category: "Groceries" },
    { id: 32, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 33, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 34, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 35, barcode: "7501000000011", name: "Product", stock: 2, price: 1.85, cost: 1.20, category: "Groceries" },
    { id: 36, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 37, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 38, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 39, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 40, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 41, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 42, barcode: "7501000000011", name: "Product", stock: 2, price: 1.85, cost: 1.20, category: "Groceries" },
    { id: 43, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 44, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 45, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 46, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 47, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 48, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 49, barcode: "7501000000011", name: "Product", stock: 2, price: 1.85, cost: 1.20, category: "Groceries" },
    { id: 50, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 51, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 52, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 53, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 54, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 55, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 56, barcode: "7501000000011", name: "Product", stock: 2, price: 1.85, cost: 1.20, category: "Groceries" },
    { id: 57, barcode: "7501000000028", name: "Product", stock: 38, price: 2.10, cost: 1.40, category: "Groceries" },
    { id: 58, barcode: "7501000000035", name: "Product", stock: 52, price: 3.45, cost: 2.40, category: "Groceries" },
    { id: 59, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" },
    { id: 60, barcode: "7501000000042", name: "Product", stock: 60, price: 1.55, cost: 1.00, category: "Groceries" }
];

const CATS = ["All", "Groceries", "Dairy", "Beverages", "Cleaning", "Snacks", "Fruits and Vegetables", "Other"];

let products = JSON.parse(localStorage.getItem('cm_products')) || structuredClone(DEFAULT_PRODUCTS);
products = products.map(p => ({ ...p, category: p.category || "Other", cost: p.cost != null ? p.cost : +(p.price * 0.65).toFixed(2), supplier: p.supplier || "" }));
let openingCash = JSON.parse(localStorage.getItem('cm_opening') || "null");
let users = [
    { id: 1, name: "Admin", pin: "1234", role: "admin" },
    { id: 2, name: "Cashier 1", pin: "0000", role: "cashier" }
];

let lowTh = parseInt(localStorage.getItem('cm_lowstock')) || 5;

let curFilter = "", curCat = "All", payMethod = "cash", salesFilter = "today";
const $ = id => document.getElementById(id);
function renderProducts(f = "") {
    curFilter = f.toLowerCase().trim();
    let list = products.filter(p => {
        const ms = p.name.toLowerCase().includes(curFilter) || p.barcode.includes(curFilter);
        const mc = curCat === "All" || p.category === curCat;
        return ms && mc;
    });
    $("grid").innerHTML = list.length ? list.map(p => {
        const low = p.stock > 0 && p.stock <= lowTh ? "low" : "";
        return `<div class="p-card ${p.stock <= 0 ? 'oos' : ''}" data-id="${p.id}">
            <span class="tag">${p.category}</span>
            <div class="bc">${p.barcode}</div>
            <div class="nm">${p.name}</div>
            <div class="meta"><span class="st ${low}">Stock: ${p.stock}</span><span class="pr">${money(p.price)}</span></div>
        </div>`;
    }).join("") : `<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--muted);">no results</div>`;
    $("grid").querySelectorAll(".p-card:not(.oos)").forEach(c => c.onclick = () => addToCart(+c.dataset.id));
}

function money(n) { return "$" + (n || 0).toFixed(2); }