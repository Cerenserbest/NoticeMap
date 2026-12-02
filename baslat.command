#!/bin/bash
# NoticeMap'i yerelde başlatır: çift tıklayın, tarayıcıda http://localhost:8000 açılır.
cd "$(dirname "$0")"
PORT=8000
echo "NoticeMap başlatılıyor: http://localhost:$PORT  (kapatmak için bu pencerede Ctrl+C)"
( sleep 1; open "http://localhost:$PORT" ) &
python3 -m http.server $PORT
