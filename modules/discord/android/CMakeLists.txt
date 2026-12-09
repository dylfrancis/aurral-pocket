cmake_minimum_required(VERSION 3.22.1)
project(aurral_discord)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(discord_partner_sdk REQUIRED CONFIG)

add_library(aurral_discord SHARED src/main/cpp/discord_bridge.cpp)
target_link_libraries(aurral_discord discord_partner_sdk::discord_partner_sdk log)
