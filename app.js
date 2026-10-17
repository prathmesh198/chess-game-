
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { Chess } = require("chess.js");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const chess = new Chess();

const players = {
    white: null,
    black: null
};

const names = {
    white: "",
    black: ""
};

const INITIAL_TIME = 10 * 60;

let remaining = {
    w: INITIAL_TIME,
    b: INITIAL_TIME
};

let activeClock = "w";
let running = false;
let lastTick = Date.now();
let gameFinished = false;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
    res.render("index");
});

function broadcastNames() {
    io.emit("playerNames", {
        white: names.white || "Waiting...",
        black: names.black || "Waiting..."
    });
}

function broadcastClock() {
    io.emit("clockState", {
        w: remaining.w,
        b: remaining.b,
        active: activeClock,
        running
    });
}

function updateClock() {
    if (!running || gameFinished) {
        lastTick = Date.now();
        return;
    }

    const now = Date.now();
    const elapsed = (now - lastTick) / 1000;
    lastTick = now;

    remaining[activeClock] = Math.max(
        0,
        remaining[activeClock] - elapsed
    );

    if (remaining[activeClock] <= 0) {
        running = false;
        gameFinished = true;

        const winner = activeClock === "w" ? "Black" : "White";

        io.emit("gameOver", `${winner} wins on time!`);
    }

    broadcastClock();
}

function startClockIfReady() {
    if (players.white && players.black && !gameFinished) {
        if (!running) {
            activeClock = chess.turn();
            running = true;
            lastTick = Date.now();
        }
    }

    broadcastClock();
}

io.on("connection", socket => {
    console.log("Connected:", socket.id);

    socket.emit("boardState", chess.fen());
    socket.emit("playerNames", {
        white: names.white || "Waiting...",
        black: names.black || "Waiting..."
    });
    broadcastClock();

    socket.on("joinGame", username => {
        if (typeof username !== "string") {
            socket.emit("joinError", "Enter a valid username.");
            return;
        }

        username = username.trim().slice(0, 20);

        if (!username) {
            socket.emit("joinError", "Enter your name.");
            return;
        }

        // Prevent assigning a player role twice.
        if (
            players.white === socket.id ||
            players.black === socket.id
        ) {
            return;
        }

        if (!players.white) {
            players.white = socket.id;
            names.white = username;
            socket.emit("playerRole", "w");
        } else if (!players.black) {
            players.black = socket.id;
            names.black = username;
            socket.emit("playerRole", "b");
        } else {
            socket.emit("spectatorRole");
        }

        broadcastNames();
        socket.emit("boardState", chess.fen());
        startClockIfReady();
    });

    socket.on("move", move => {
        updateClock();

        if (gameFinished) {
            socket.emit("invalidMove", "The game has ended.");
            return;
        }

        if (!move || typeof move.from !== "string" ||
            typeof move.to !== "string") {
            socket.emit("invalidMove", "Invalid move format.");
            return;
        }

        const turn = chess.turn();

        if (
            (turn === "w" && socket.id !== players.white) ||
            (turn === "b" && socket.id !== players.black)
        ) {
            socket.emit("invalidMove", "It is not your turn.");
            return;
        }

        if (!running || remaining[turn] <= 0) {
            socket.emit("invalidMove", "The clock is not running.");
            return;
        }

        try {
            const result = chess.move({
                from: move.from,
                to: move.to,
                promotion: move.promotion || "q"
            });

            if (!result) {
                socket.emit("invalidMove", "Illegal chess move.");
                return;
            }

            if (chess.isGameOver()) {
                running = false;
                gameFinished = true;

                if (chess.isCheckmate()) {
                    const winner = chess.turn() === "w" ? "Black" : "White";
                    io.emit("gameOver", `Checkmate! ${winner} wins.`);
                } else {
                    io.emit("gameOver", "Game over — draw.");
                }
            } else {
                activeClock = chess.turn();
                lastTick = Date.now();
            }

            io.emit("boardState", chess.fen());
            broadcastClock();

        } catch (error) {
            console.log("Move error:", error.message);
            socket.emit("invalidMove", "Illegal chess move.");
        }
    });

    socket.on("disconnect", () => {
        console.log("Disconnected:", socket.id);

        if (players.white === socket.id) {
            players.white = null;
            names.white = "";
        }

        if (players.black === socket.id) {
            players.black = null;
            names.black = "";
        }

        // Pause the clock until both players have rejoined.
        running = false;
        lastTick = Date.now();

        broadcastNames();
        broadcastClock();
    });
});

setInterval(() => {
    updateClock();
}, 250);

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log(`Chess server running at http://localhost:${PORT}`);
});
