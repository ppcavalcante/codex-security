<?php
function handler() {
    $chosen = choose(getenv('FIXTURE'));
    file_put_contents('example.txt', $chosen);
}
