package com.pesekatesh.friend;

import com.pesekatesh.user.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface FriendshipRepository extends JpaRepository<Friendship, Long> {
    Optional<Friendship> findByPairKey(String pairKey);
    List<Friendship> findByRequesterOrAddressee(User requester, User addressee);
}
