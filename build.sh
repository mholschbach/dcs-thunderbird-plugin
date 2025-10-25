#/bin/sh

cd "$(dirname "$0")"

releasefile="dcs-"$(jq -r .version manifest.json)".xpi"

if [ -f "$releasefile" ]; then
    rm "$releasefile"
fi

zip -r "$releasefile" manifest.json background/ images/ messagePopup/